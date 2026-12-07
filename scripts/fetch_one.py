#!/usr/bin/env python3
"""Fetch one symbol for the add-stock form. Prints JSON to stdout. Does not write the seed cache."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
import marketlib as m


def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "usage: fetch_one.py SYMBOL"}))
        sys.exit(2)
    symbol = sys.argv[1].strip().upper()
    if not symbol or len(symbol) > 14 or any(ch not in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-^" for ch in symbol):
        print(json.dumps({"error": "invalid symbol"}))
        sys.exit(2)
    session = requests.Session()
    out: dict = {"symbol": symbol, "yahoo": None, "nasdaq": None, "eps": [], "errors": []}
    try:
        bars, _adj = m.fetch_yahoo_daily(symbol, session)
        out["yahoo"] = _columns(bars)
    except Exception as exc:  # noqa: BLE001
        out["errors"].append(f"yahoo: {exc}")
    if m.overlay_allowed(symbol) and "." not in symbol:
        try:
            nq = m.fetch_nasdaq_daily(symbol, session)
            out["nasdaq"] = _columns(nq) if nq else None
        except Exception as exc:  # noqa: BLE001
            out["errors"].append(f"nasdaq: {exc}")
    else:
        out["nasdaq_skipped"] = True
    if "--eps" in sys.argv:
        try:
            from fetch_eps import fetch_eps, load_cik_map

            cik = load_cik_map(session).get(symbol)
            if cik:
                out["eps"] = fetch_eps(session, cik)
        except Exception as exc:  # noqa: BLE001
            out["errors"].append(f"eps: {exc}")
    print(json.dumps(out))


def _columns(bars: list[m.Bar]) -> dict:
    return {
        "date": [bar.date for bar in bars],
        "open": [round(bar.open, 6) for bar in bars],
        "high": [round(bar.high, 6) for bar in bars],
        "low": [round(bar.low, 6) for bar in bars],
        "close": [round(bar.close, 6) for bar in bars],
        "volume": [int(round(bar.volume)) for bar in bars],
    }


if __name__ == "__main__":
    main()
