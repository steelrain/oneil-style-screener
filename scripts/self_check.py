#!/usr/bin/env python3
"""Deterministic checks for week bars, splits, and move measurement."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import marketlib as m


def bar(iso: str, price: float, volume: float = 100.0) -> m.Bar:
    return m.Bar(iso, price, price + 1, price - 1, price, volume)


def main() -> None:
    check_weeks()
    check_sma()
    check_splits()
    check_measure()
    check_friday()
    check_refresh_guard()
    print("self_check ok")


def check_friday() -> None:
    # 2024-01-01 was a Monday; that week ends Friday 2024-01-05.
    assert m.friday_key("2024-01-01") == "2024-01-05"
    assert m.friday_key("2024-01-05") == "2024-01-05"
    assert m.friday_key("2024-01-06") == "2024-01-12"


def check_weeks() -> None:
    daily = [
        bar("2024-01-01", 10, 1),
        bar("2024-01-02", 12, 1),
        bar("2024-01-03", 11, 1),
        bar("2024-01-04", 13, 1),
        bar("2024-01-05", 9, 1),
        bar("2024-01-08", 20, 5),
    ]
    weekly = m.to_weekly(daily)
    assert len(weekly) == 2, weekly
    assert weekly[0].date == "2024-01-05"
    assert weekly[0].open == 10
    assert weekly[0].high == 14  # 13+1
    assert weekly[0].low == 8  # 9-1
    assert weekly[0].close == 9
    assert weekly[0].volume == 5
    assert weekly[1].date == "2024-01-08"
    assert weekly[1].close == 20


def check_sma() -> None:
    values = m.sma([1, 2, 3, 4, 5], 3)
    assert values == [None, None, 2, 3, 4], values


def check_splits() -> None:
    raw = [
        m.Bar("2020-08-28", 100, 104, 96, 100, 10),
        m.Bar("2020-08-31", 26, 28, 24, 25, 40),
    ]
    adjusted = m.apply_splits(raw, [("2020-08-31", 4.0)])
    assert abs(adjusted[0].close - 25) < 1e-9
    assert abs(adjusted[0].volume - 40) < 1e-9
    assert abs(adjusted[1].close - 25) < 1e-9
    assert abs(adjusted[1].volume - 40) < 1e-9


def check_measure() -> None:
    # Two weeks in 2020-01 and two in 2020-04. Listed gain matches the second start week.
    weekly = [
        m.Bar("2020-01-03", 10, 11, 8, 10, 1),
        m.Bar("2020-01-10", 12, 13, 10, 12, 1),
        m.Bar("2020-01-17", 12, 14, 11, 13, 1),
        m.Bar("2020-04-03", 20, 30, 19, 28, 1),
        m.Bar("2020-04-10", 22, 40, 21, 39, 1),
    ]
    # From 2020-01-10 low 10 to 2020-04-10 high 40 = 300%, index distance 3.
    pair = m.best_move_pair(weekly, "2020-01", "2020-04", 300, 3)
    assert pair is not None
    assert pair["start_date"] == "2020-01-10", pair
    assert pair["peak_date"] == "2020-04-10", pair
    assert abs(pair["gain_pct"] - 300) < 1e-6
    assert pair["weeks"] == 3
    badge, gain_status, week_status = m.classify_reproduction(300, 300, 3, 3)
    assert badge == "pass" and gain_status == "pass" and week_status == "pass"
    badge, _, _ = m.classify_reproduction(120, 700, 20, 70)
    assert badge == "fail"
    assert "DD" in m.SUCCESSOR_TICKERS and not m.overlay_allowed("DD")
    assert m.overlay_allowed("AAPL")


def check_refresh_guard() -> None:
    m.assert_refresh_complete(100, 100, "same")
    m.assert_refresh_complete(100, None, "first")
    try:
        m.assert_refresh_complete(0, 10, "empty")
    except RuntimeError as exc:
        assert "no rows" in str(exc)
    else:
        raise AssertionError("empty refresh should fail")
    try:
        m.assert_refresh_complete(80, 100, "short")
    except RuntimeError as exc:
        assert "under 90%" in str(exc)
    else:
        raise AssertionError("short refresh should fail")


if __name__ == "__main__":
    main()
