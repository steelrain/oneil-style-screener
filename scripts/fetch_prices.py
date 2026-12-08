#!/usr/bin/env python3
"""Download public daily bars and cache them in the repo.

Yahoo chart API: split-adjusted OHLC (not dividend-adjusted) plus adj_close.
Nasdaq chart API: second source, except successor tickers DD, KALU, SKY, L.
Stooq CSV is probed once and not used when the endpoint refuses.
"""

from __future__ import annotations

import json
import sqlite3
import sys
import time
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
import marketlib as m


def main() -> None:
    only = set()
    refresh = "--refresh" in sys.argv
    for arg in sys.argv[1:]:
        if arg.startswith("--only="):
            only = {part.strip().upper() for part in arg.split("=", 1)[1].split(",") if part.strip()}
    catalog = m.load_catalog()
    symbols = m.chart_symbols(catalog)
    if only:
        symbols = [symbol for symbol in symbols if symbol in only]
    m.YAHOO_DIR.mkdir(parents=True, exist_ok=True)
    m.NASDAQ_DIR.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    log: list[dict] = []

    stooq = m.probe_stooq(session)
    print(f"stooq probe ok={stooq['ok']} status={stooq['status']} sample={stooq['sample'][:80]!r}")

    jobs: list[tuple[str, str]] = [(symbol, "equity") for symbol in symbols]
    if not only or "GSPC" in only:
        jobs.append(("^GSPC", "index"))
    if not only or "SPY" in only:
        jobs.append(("SPY", "etf"))
    if only and not jobs:
        print(f"No catalog symbols match --only={','.join(sorted(only))}", file=sys.stderr)
        sys.exit(1)

    for symbol, kind in jobs:
        cache_name = "GSPC" if symbol == "^GSPC" else symbol
        yahoo_path = m.YAHOO_DIR / f"{cache_name}.csv"
        nasdaq_path = m.NASDAQ_DIR / f"{cache_name}.csv"
        entry = {"symbol": cache_name, "yahoo": None, "nasdaq": None, "overlay": False}
        try:
            if yahoo_path.exists() and not refresh and yahoo_path.stat().st_size > 200:
                entry["yahoo"] = "cached"
            else:
                bars, adj = m.fetch_yahoo_daily(symbol, session)
                old = m.read_csv(yahoo_path) if yahoo_path.exists() else []
                m.assert_refresh_complete(len(bars), len(old) or None, f"Yahoo {cache_name}")
                m.write_csv(yahoo_path, bars, adj)
                entry["yahoo"] = len(bars)
                time.sleep(0.15)
        except Exception as exc:  # noqa: BLE001 - keep the previous file
            entry["yahoo_error"] = str(exc)
            print(f"  YAHOO FAIL {symbol}: {exc}", file=sys.stderr)
        allow_overlay = kind != "index" and m.overlay_allowed(cache_name)
        entry["overlay"] = allow_overlay
        if allow_overlay or cache_name == "SPY":
            try:
                if nasdaq_path.exists() and not refresh and nasdaq_path.stat().st_size > 200:
                    entry["nasdaq"] = "cached"
                else:
                    bars = m.fetch_nasdaq_daily(symbol, session)
                    old = m.read_csv(nasdaq_path) if nasdaq_path.exists() else []
                    m.assert_refresh_complete(len(bars), len(old) or None, f"Nasdaq {cache_name}")
                    m.write_csv(nasdaq_path, bars)
                    entry["nasdaq"] = len(bars)
                    time.sleep(0.15)
            except Exception as exc:  # noqa: BLE001
                entry["nasdaq_error"] = str(exc)
                print(f"  NASDAQ FAIL {symbol}: {exc}", file=sys.stderr)
        else:
            entry["nasdaq"] = "skipped"
        log.append(entry)
        print(f"{cache_name:8} yahoo={entry['yahoo']} nasdaq={entry['nasdaq']}")

    failures = [
        entry for entry in log if entry.get("yahoo_error") or entry.get("nasdaq_error")
    ]
    status = {
        "stooq": stooq,
        "symbols": log,
        "failures": len(failures),
        "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    m.write_text_atomic(m.CACHE / "source_status.json", json.dumps(status, indent=2))
    if failures:
        names = ", ".join(
            f"{entry['symbol']} yahoo={entry.get('yahoo_error', 'ok')} nasdaq={entry.get('nasdaq_error', 'ok')}"
            for entry in failures
        )
        print(f"Price source failed for {len(failures)} symbol(s); existing files were left unchanged: {names}", file=sys.stderr)
        sys.exit(1)
    if not only:
        build_sqlite(catalog)
    print(f"wrote {m.CACHE / 'source_status.json'}")


def build_sqlite(catalog: dict) -> None:
    temporary = m.DB_PATH.with_suffix(".building")
    if temporary.exists():
        temporary.unlink()
    connection = sqlite3.connect(temporary)
    connection.executescript((m.ROOT / "data" / "schema.sql").read_text())
    for item in catalog["items"]:
        connection.execute("INSERT INTO leaders (no, payload) VALUES (?, ?)", (item["no"], json.dumps(item)))
    inserted = 0
    for path in sorted(m.YAHOO_DIR.glob("*.csv")):
        symbol = path.stem
        bars = m.read_csv(path)
        adj = _read_adj(path)
        connection.execute(
            "INSERT OR REPLACE INTO symbols (symbol, market, currency, yahoo_symbol, nasdaq_symbol, asset_class, overlay_allowed) VALUES (?, 'US', 'USD', ?, ?, ?, ?)",
            (
                symbol,
                "^GSPC" if symbol == "GSPC" else symbol,
                None if symbol in m.SUCCESSOR_TICKERS or symbol == "GSPC" else symbol,
                "index" if symbol == "GSPC" else ("etf" if symbol == "SPY" else "stocks"),
                0 if symbol in m.SUCCESSOR_TICKERS or symbol == "GSPC" else 1,
            ),
        )
        connection.executemany(
            "INSERT OR REPLACE INTO price_bars (source, symbol, date, open, high, low, close, volume, adj_close) VALUES ('yahoo', ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                (symbol, bar.date, bar.open, bar.high, bar.low, bar.close, bar.volume, adj[i] if i < len(adj) else None)
                for i, bar in enumerate(bars)
            ],
        )
        inserted += len(bars)
    for path in sorted(m.NASDAQ_DIR.glob("*.csv")):
        symbol = path.stem
        bars = m.read_csv(path)
        connection.executemany(
            "INSERT OR REPLACE INTO price_bars (source, symbol, date, open, high, low, close, volume, adj_close) VALUES ('nasdaq', ?, ?, ?, ?, ?, ?, ?, NULL)",
            [(symbol, bar.date, bar.open, bar.high, bar.low, bar.close, bar.volume) for bar in bars],
        )
        inserted += len(bars)
    connection.commit()
    connection.close()
    temporary.replace(m.DB_PATH)
    print(f"sqlite {m.DB_PATH} rows~{inserted}")


def _read_adj(path: Path) -> list[float | None]:
    import csv

    values: list[float | None] = []
    with path.open() as handle:
        reader = csv.DictReader(handle)
        if "adj_close" not in (reader.fieldnames or []):
            return values
        for row in reader:
            text = row.get("adj_close") or ""
            values.append(float(text) if text else None)
    return values


if __name__ == "__main__":
    main()
