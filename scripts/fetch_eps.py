#!/usr/bin/env python3
"""Best-effort quarterly diluted EPS from SEC companyfacts.

Missing tickers stay missing. Nothing is filled in from memory.
YTD facts are differenced only when a fiscal year has no duration-based
quarter, and those rows are marked derived_from_ytd.
"""

from __future__ import annotations

import json
import sqlite3
import sys
import time
from datetime import date, datetime
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
import marketlib as m

CONCEPTS = ("EarningsPerShareDiluted", "EarningsPerShareBasic")


def main() -> None:
    catalog = m.load_catalog()
    symbols = [symbol for symbol in m.chart_symbols(catalog) if symbol not in {"GSPC", "SPY"}]
    m.EPS_DIR.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    cik_map = load_cik_map(session)
    found = 0
    for symbol in symbols:
        path = m.EPS_DIR / f"{symbol}.json"
        if path.exists() and "--refresh" not in sys.argv and path.stat().st_size > 2:
            print(f"{symbol:8} eps cached")
            found += 1
            continue
        cik = cik_map.get(symbol.upper())
        if not cik:
            path.write_text("[]")
            print(f"{symbol:8} eps no CIK")
            continue
        try:
            rows = fetch_eps(session, cik)
        except Exception as exc:  # noqa: BLE001
            path.write_text("[]")
            print(f"{symbol:8} eps FAIL {exc}")
            continue
        path.write_text(json.dumps(rows))
        print(f"{symbol:8} eps {len(rows)}")
        if rows:
            found += 1
        time.sleep(0.12)
    store_sqlite()
    print(f"eps files with rows: {found}/{len(symbols)}")


def load_cik_map(session: requests.Session) -> dict[str, str]:
    response = session.get("https://www.sec.gov/files/company_tickers.json", headers=m.SEC_UA, timeout=40)
    response.raise_for_status()
    payload = response.json()
    mapping = {}
    for row in payload.values():
        ticker = str(row.get("ticker") or "").upper()
        cik = row.get("cik_str")
        if ticker and cik is not None:
            mapping[ticker] = f"{int(cik):010d}"
    return mapping


def fetch_eps(session: requests.Session, cik: str) -> list[dict]:
    url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"
    response = session.get(url, headers=m.SEC_UA, timeout=60)
    response.raise_for_status()
    facts = response.json().get("facts", {}).get("us-gaap", {})
    for concept in CONCEPTS:
        node = facts.get(concept)
        if not node:
            continue
        units = node.get("units", {})
        rows = units.get("USD/shares") or next(iter(units.values()), [])
        quarterly = duration_quarters(rows, concept)
        if quarterly:
            return quarterly
        derived = derive_from_ytd(rows, concept)
        if derived:
            return derived
    return []


def duration_quarters(rows: list[dict], concept: str) -> list[dict]:
    picked: dict[str, dict] = {}
    for row in rows:
        end = row.get("end")
        start = row.get("start")
        fp = row.get("fp") or ""
        form = row.get("form") or ""
        if not end or not start or not str(fp).startswith("Q"):
            continue
        if form not in {"10-Q", "10-K", "10-Q/A", "10-K/A"}:
            continue
        try:
            span = (date.fromisoformat(end) - date.fromisoformat(start)).days
        except ValueError:
            continue
        if span < 70 or span > 115:
            continue
        val = row.get("val")
        if val is None:
            continue
        current = picked.get(end)
        filed = row.get("filed") or ""
        if current is None or filed >= (current.get("filed") or ""):
            picked[end] = _row(end, filed, fp, form, float(val), concept, False)
    return sorted(picked.values(), key=lambda item: item["fiscal_end"])


def derive_from_ytd(rows: list[dict], concept: str) -> list[dict]:
    """Difference YTD quarter facts within one fiscal year. Marked derived."""
    by_year: dict[int, dict[str, dict]] = {}
    for row in rows:
        end = row.get("end")
        start = row.get("start")
        fp = str(row.get("fp") or "")
        if not end or not start or fp not in {"Q1", "Q2", "Q3", "Q4", "FY"}:
            continue
        try:
            span = (date.fromisoformat(end) - date.fromisoformat(start)).days
        except ValueError:
            continue
        if span < 70:
            continue
        year = int(end[:4])
        # Group by fiscal year-end month+day family using FY end when present.
        slot = by_year.setdefault(year, {})
        filed = row.get("filed") or ""
        prev = slot.get(fp)
        if prev is None or filed >= prev.get("_filed", ""):
            slot[fp] = {"end": end, "val": row.get("val"), "filed": filed, "form": row.get("form") or "", "_filed": filed, "span": span}
    out: dict[str, dict] = {}
    for slot in by_year.values():
        order = ["Q1", "Q2", "Q3", "Q4"]
        running = 0.0
        ok = True
        pieces = []
        for fp in order:
            fact = slot.get(fp)
            if not fact or fact.get("val") is None:
                ok = False
                break
            value = float(fact["val"])
            # A short Q1 is already a quarter; longer spans are YTD.
            quarter = value if fact["span"] <= 115 and fp == "Q1" else value - running
            running = value
            pieces.append((fp, fact, quarter))
        if not ok:
            continue
        for fp, fact, quarter in pieces:
            out[fact["end"]] = _row(fact["end"], fact["filed"], fp, fact["form"], quarter, concept, True)
    return sorted(out.values(), key=lambda item: item["fiscal_end"])


def _row(end: str, filed: str, fp: str, form: str, value: float, concept: str, derived: bool) -> dict:
    return {
        "fiscal_end": end,
        "filed": filed or None,
        "fp": fp,
        "form": form,
        "eps": round(value, 4),
        "concept": concept,
        "derived_from_ytd": derived,
        "source": "sec-edgar-companyfacts",
    }


def store_sqlite() -> None:
    if not m.DB_PATH.exists():
        return
    connection = sqlite3.connect(m.DB_PATH)
    connection.execute(
        """CREATE TABLE IF NOT EXISTS eps (
            symbol TEXT NOT NULL, fiscal_end TEXT NOT NULL, filed TEXT, fp TEXT, form TEXT,
            eps REAL, concept TEXT, derived_from_ytd INTEGER NOT NULL DEFAULT 0,
            source TEXT NOT NULL, PRIMARY KEY (symbol, fiscal_end, source))"""
    )
    for path in sorted(m.EPS_DIR.glob("*.json")):
        rows = json.loads(path.read_text())
        connection.executemany(
            """INSERT OR REPLACE INTO eps
               (symbol, fiscal_end, filed, fp, form, eps, concept, derived_from_ytd, source)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            [
                (
                    path.stem,
                    row["fiscal_end"],
                    row.get("filed"),
                    row.get("fp"),
                    row.get("form"),
                    row.get("eps"),
                    row.get("concept"),
                    1 if row.get("derived_from_ytd") else 0,
                    row.get("source"),
                )
                for row in rows
            ],
        )
    connection.commit()
    connection.close()


if __name__ == "__main__":
    main()
