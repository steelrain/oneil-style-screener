#!/usr/bin/env python3
"""Check catalog move windows against cached public prices.

Seed rows do not carry base patterns except where the catalog already has one
(Chrysler, and that series is not chartable). This script does not invent
pivots or pattern names. It checks listed gain and weeks, and Yahoo vs Nasdaq
on the move window when overlay is allowed.
"""

from __future__ import annotations

import json
import statistics
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import marketlib as m


def main() -> None:
    catalog = m.load_catalog()
    items = []
    for item in catalog["items"]:
        items.append(evaluate(item))
    summary = summarize(items)
    payload = {
        "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "price_basis": "yahoo split-adjusted OHLC, not dividend-adjusted; weekly bars end on the last session of the Friday week",
        "second_source": "nasdaq chart API; stooq CSV was not used",
        "method": (
            "For rows with start and peak months, search weekly bars inside those months. "
            "Report the low-to-high pair closest to the listed gain and week count. "
            "Weeks are the index distance between those weekly bars. "
            "Pass: gain within 15 percentage points or 5% relative, and weeks within 3. "
            "Warn: gain within 40 points or 12% relative, and weeks within 6. "
            "No base pattern is inferred. Successor tickers DD, KALU, SKY, L are not overlay-checked."
        ),
        "summary": summary,
        "items": items,
    }
    report_dir = m.ROOT / "reports"
    report_dir.mkdir(exist_ok=True)
    (report_dir / "validation.json").write_text(json.dumps(payload, indent=2))
    (report_dir / "validation.md").write_text(render_markdown(payload))
    print(json.dumps(summary, indent=2))


def evaluate(item: dict) -> dict:
    no = item["no"]
    coverage = item.get("data_coverage")
    ticker = (item.get("ticker_yahoo") or "").strip()
    base = {
        "no": no,
        "ticker": ticker or None,
        "company": item.get("company"),
        "tier": item.get("tier"),
        "data_coverage": coverage,
        "data_entity": item.get("data_entity"),
        "badge": coverage if coverage != "covers_move" else "missing_prices",
        "listed_gain_pct": item.get("gain_pct"),
        "listed_weeks": item.get("duration_weeks"),
        "base_pattern": item.get("base_pattern") or "",
        "measurement": None,
        "stats": None,
        "second_source": None,
    }
    if coverage == "none":
        base["badge"] = "no_data"
        return base
    if coverage == "covers_move_unverified":
        base["badge"] = "unverified"
        base["second_source"] = second_source(ticker, None, None)
        return base
    if coverage == "after_move_only":
        base["badge"] = "after_move_only"
        if ticker in m.SUCCESSOR_TICKERS:
            base["second_source"] = {"status": "skipped_successor"}
        else:
            base["second_source"] = second_source(ticker, None, None)
        return base
    if coverage == "series_only":
        base["badge"] = "series_only"
        if item.get("data_entity") == "successor_entity":
            base["second_source"] = {"status": "skipped_successor"}
        elif ticker:
            base["second_source"] = second_source(ticker, None, None)
        return base
    if not item.get("move_start_ym") or not item.get("move_peak_ym"):
        base["badge"] = "no_window"
        return base
    yahoo = m.read_csv(m.YAHOO_DIR / f"{ticker}.csv")
    if len(yahoo) < 30:
        base["badge"] = "missing_prices"
        return base
    weekly = m.to_weekly(yahoo)
    pair = m.best_move_pair(
        weekly,
        item["move_start_ym"],
        item["move_peak_ym"],
        float(item["gain_pct"]),
        float(item["duration_weeks"]),
    )
    if not pair:
        base["badge"] = "no_window_in_data"
        return base
    badge, gain_status, week_status = m.classify_reproduction(
        pair["gain_pct"], float(item["gain_pct"]), int(pair["weeks"]), float(item["duration_weeks"])
    )
    start_i = pair["start_index"]
    stats = {
        "computed_gain_pct": round(pair["gain_pct"], 2),
        "computed_weeks": pair["weeks"],
        "gain_diff_pp": round(pair["gain_pct"] - float(item["gain_pct"]), 2),
        "weeks_diff": pair["weeks"] - int(item["duration_weeks"]),
        "low_week_dist_ma10_pct": _round(m.week_ma_distance(weekly, start_i, 10)),
        "low_week_dist_ma40_pct": _round(m.week_ma_distance(weekly, start_i, 40)),
        "low_week_volume_vs_prior10_pct": _volume_vs(weekly, start_i),
        "peak_week_volume_vs_prior10_pct": _volume_vs(weekly, pair["peak_index"]),
    }
    measurement = {
        "start_date": pair["start_date"],
        "start_low": round(pair["start_low"], 6),
        "peak_date": pair["peak_date"],
        "peak_high": round(pair["peak_high"], 6),
        "gain_pct": round(pair["gain_pct"], 2),
        "weeks": pair["weeks"],
        "gain_status": gain_status,
        "weeks_status": week_status,
    }
    base.update(
        {
            "badge": badge,
            "measurement": measurement,
            "stats": stats,
            "second_source": second_source(ticker, pair["start_date"], pair["peak_date"]),
        }
    )
    return base


def _round(value: float | None) -> float | None:
    if value is None:
        return None
    return round(value, 2)


def _volume_vs(weekly: list[m.Bar], index: int) -> float | None:
    average = m.prior_average_volume(weekly, index, 10)
    if not average:
        return None
    return round((weekly[index].volume / average - 1.0) * 100.0, 1)


def second_source(ticker: str, start: str | None, end: str | None) -> dict:
    if not ticker:
        return {"status": "missing"}
    if ticker in m.SUCCESSOR_TICKERS:
        return {"status": "skipped_successor"}
    other = m.read_csv(m.NASDAQ_DIR / f"{ticker}.csv")
    yahoo = m.read_csv(m.YAHOO_DIR / f"{ticker}.csv")
    if not other or not yahoo:
        return {"status": "missing"}
    scale = m.scale_ratio(yahoo, other)
    stats = m.source_diff_stats(yahoo, other, scale, start, end)
    stats["scale_yahoo_over_nasdaq"] = None if scale is None else round(scale, 4)
    return stats


def summarize(items: list[dict]) -> dict:
    def count(key: str) -> int:
        return sum(1 for item in items if item["badge"] == key)

    measured = [item for item in items if item.get("stats")]
    gains = [item["stats"]["computed_gain_pct"] for item in measured]
    weeks = [item["stats"]["computed_weeks"] for item in measured]
    ma10 = [item["stats"]["low_week_dist_ma10_pct"] for item in measured if item["stats"]["low_week_dist_ma10_pct"] is not None]
    second = {}
    for item in items:
        status = (item.get("second_source") or {}).get("status")
        if status:
            second[status] = second.get(status, 0) + 1
    core = [item for item in items if item["tier"] == "core_book_list"]
    return {
        "rows": len(items),
        "core": len(core),
        "supplement": sum(1 for item in items if item["tier"] == "supplement_post2008"),
        "book_chart_extra": sum(1 for item in items if item["tier"] == "book_chart_extra"),
        "badges": {
            "pass": count("pass"),
            "warn": count("warn"),
            "fail": count("fail"),
            "unverified": count("unverified"),
            "after_move_only": count("after_move_only"),
            "no_data": count("no_data"),
            "missing_prices": count("missing_prices"),
            "series_only": count("series_only"),
            "no_window": count("no_window"),
            "no_window_in_data": count("no_window_in_data"),
        },
        "second_source": second,
        "medians": {
            "computed_gain_pct": None if not gains else round(statistics.median(gains), 1),
            "computed_weeks": None if not weeks else round(statistics.median(weeks), 1),
            "low_week_dist_ma10_pct": None if not ma10 else round(statistics.median(ma10), 2),
        },
    }


def render_markdown(payload: dict) -> str:
    summary = payload["summary"]
    lines = [
        "# 검증 보고서",
        "",
        "카탈로그에 적힌 상승률·주수와, 우리가 공개 일봉으로 만든 주봉을 대조한 결과입니다. 베이스 패턴은 만들지 않았습니다.",
        "",
        payload["method"],
        "",
        f"생성: {payload['generated']}",
        "",
        "## 요약",
        "",
        "```json",
        json.dumps(summary, indent=2, ensure_ascii=False),
        "```",
        "",
        "## 구간이 있는 종목",
        "",
        "| no | 티커 | 회사 | 배지 | 목록 % | 계산 % | 목록 주 | 계산 주 | 저점주 10주 이격 | 2차 출처 |",
        "|---:|---|---|---|---:|---:|---:|---:|---:|---|",
    ]
    for item in payload["items"]:
        if not item.get("measurement"):
            continue
        meas = item["measurement"]
        stats = item["stats"]
        second = (item.get("second_source") or {}).get("status")
        lines.append(
            f"| {item['no']} | {item['ticker']} | {item['company']} | {item['badge']} | "
            f"{item['listed_gain_pct']} | {meas['gain_pct']} | {item['listed_weeks']} | {meas['weeks']} | "
            f"{stats['low_week_dist_ma10_pct']} | {second} |"
        )
    lines += [
        "",
        "## 구간을 그리지 않는 행",
        "",
        "미확인(날짜 공란), 이동 이후 데이터만, 데이터 없음은 상승 구간 음영을 넣지 않습니다.",
        "",
    ]
    for item in payload["items"]:
        if item.get("measurement"):
            continue
        lines.append(f"- {item['no']} {item['ticker'] or '—'} {item['company']}: {item['badge']}")
    lines.append("")
    return "\n".join(lines)


if __name__ == "__main__":
    main()
