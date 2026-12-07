#!/usr/bin/env python3
"""Write the JSON files the static viewer loads."""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import marketlib as m


def main() -> None:
    m.EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    price_dir = m.EXPORT_DIR / "prices"
    price_dir.mkdir(exist_ok=True)
    shutil.copyfile(m.CATALOG_PATH, m.EXPORT_DIR / "leaders.json")
    report = m.ROOT / "reports" / "validation.json"
    if report.exists():
        shutil.copyfile(report, m.EXPORT_DIR / "validation.json")
    status = m.CACHE / "source_status.json"
    if status.exists():
        shutil.copyfile(status, m.EXPORT_DIR / "source_status.json")

    index_bars = m.read_csv(m.YAHOO_DIR / "GSPC.csv")
    (m.EXPORT_DIR / "index_gspc.json").write_text(
        json.dumps(
            {
                "symbol": "^GSPC",
                "source": "yahoo",
                "price_basis": "index level as published",
                "date": [bar.date for bar in index_bars],
                "close": [round(bar.close, 4) for bar in index_bars],
            },
            separators=(",", ":"),
        )
    )
    symbols = set(m.chart_symbols(m.load_catalog()))
    symbols.add("SPY")
    for symbol in sorted(symbols):
        yahoo = m.read_csv(m.YAHOO_DIR / f"{symbol}.csv")
        if not yahoo:
            continue
        nasdaq = m.read_csv(m.NASDAQ_DIR / f"{symbol}.csv") if m.overlay_allowed(symbol) else []
        scale = m.scale_ratio(yahoo, nasdaq) if nasdaq else None
        eps_path = m.EPS_DIR / f"{symbol}.json"
        eps = json.loads(eps_path.read_text()) if eps_path.exists() else []
        payload = {
            "symbol": symbol,
            "price_basis": "split_adjusted_not_dividend_adjusted",
            "volume_basis": "yahoo volume split-adjusted; nasdaq volume as published",
            "scale_yahoo_over_nasdaq": None if scale is None else round(scale, 6),
            "overlay_allowed": m.overlay_allowed(symbol),
            "yahoo": _columns(yahoo),
            "nasdaq": _columns(nasdaq) if nasdaq else None,
            "eps": eps,
        }
        (price_dir / f"{symbol}.json").write_text(json.dumps(payload, separators=(",", ":")))
        print(f"export {symbol} yahoo={len(yahoo)} nasdaq={len(nasdaq)} eps={len(eps)}")
    print(f"export dir {m.EXPORT_DIR}")


def _columns(bars: list[m.Bar]) -> dict:
    return {
        "date": [bar.date for bar in bars],
        "open": [_px(bar.open) for bar in bars],
        "high": [_px(bar.high) for bar in bars],
        "low": [_px(bar.low) for bar in bars],
        "close": [_px(bar.close) for bar in bars],
        "volume": [int(round(bar.volume)) for bar in bars],
    }


def _px(value: float) -> float:
    absolute = abs(value)
    if absolute >= 100:
        return round(value, 2)
    if absolute >= 1:
        return round(value, 4)
    return round(value, 6)


if __name__ == "__main__":
    main()
