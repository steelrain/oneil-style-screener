"""Shared price math for the market-leaders catalog.

Price basis
    Yahoo chart-API quote OHLC and volume are already split-adjusted. We store
    them as published and do not apply split events again. We do not dividend-adjust
    the chart series. Yahoo adj_close (splits and dividends) is an extra column.
    Nasdaq chart OHLC is stored as published. Stooq bulk CSV is not used: the
    download endpoint answers "Access denied" after the bot challenge.

Week bars
    A week is the set of sessions whose Friday (or the Friday of that week)
    is the same. The bar is dated on the last session in the week, not on a
    holiday Friday. Open is the first session, high/low the extremes, close
    the last session, volume the sum.

Move measurement
    For a catalog row with start month S and peak month P we look at weekly
    bars dated in those months. Every pair (low of a week in S, high of a
    later week in P) is a candidate. The reported pair is the one closest to
    the listed gain and listed week count. That is a reproducibility check of
    the public list, not a base-pattern label. Weeks are the number of weekly
    bars from the start week to the peak week, minus one (index difference).
"""

from __future__ import annotations

import csv
import json
import statistics
import time
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Iterable
from zoneinfo import ZoneInfo

import requests

ROOT = Path(__file__).resolve().parents[1]
CATALOG_PATH = ROOT / "data" / "catalog" / "leaders.json"
CACHE = ROOT / "data" / "cache"
YAHOO_DIR = CACHE / "yahoo"
NASDAQ_DIR = CACHE / "nasdaq"
EPS_DIR = CACHE / "eps"
EXPORT_DIR = ROOT / "web" / "public" / "data"
DB_PATH = ROOT / "data" / "market.sqlite"

NY = ZoneInfo("America/New_York")

# Current tickers that are successor entities, not the historical company.
# Do not overlay-validate these or present them as the old firm.
SUCCESSOR_TICKERS = frozenset({"DD", "KALU", "SKY", "L"})

YAHOO_UA = {
    "User-Agent": "Mozilla/5.0 (compatible; MarketLeadersViewer/1.0; research)",
    "Accept": "application/json",
}
NASDAQ_UA = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json",
    "Origin": "https://www.nasdaq.com",
    "Referer": "https://www.nasdaq.com/",
}
SEC_UA = {
    "User-Agent": "oneil-style-screener/1.0 research@example.com",
    "Accept": "application/json",
}


@dataclass
class Bar:
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: float

    def as_row(self, adj_close: float | None = None) -> list:
        row = [
            self.date,
            _num(self.open),
            _num(self.high),
            _num(self.low),
            _num(self.close),
            int(round(self.volume)),
        ]
        if adj_close is not None:
            row.append(_num(adj_close))
        return row


def _num(value: float) -> float:
    return round(float(value), 6)


def load_catalog(path: Path = CATALOG_PATH) -> dict:
    return json.loads(path.read_text())


def friday_key(iso: str) -> str:
    """Friday of the calendar week containing iso (YYYY-MM-DD)."""
    d = date.fromisoformat(iso)
    return (d + timedelta(days=(4 - d.weekday()) % 7)).isoformat()


def to_weekly(daily: list[Bar]) -> list[Bar]:
    groups: dict[str, list[Bar]] = {}
    order: list[str] = []
    for bar in daily:
        key = friday_key(bar.date)
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(bar)
    weekly: list[Bar] = []
    for key in order:
        group = groups[key]
        weekly.append(
            Bar(
                date=group[-1].date,
                open=group[0].open,
                high=max(bar.high for bar in group),
                low=min(bar.low for bar in group),
                close=group[-1].close,
                volume=sum(bar.volume for bar in group),
            )
        )
    return weekly


def sma(values: list[float | None], window: int) -> list[float | None]:
    out: list[float | None] = [None] * len(values)
    total = 0.0
    count = 0
    for i, value in enumerate(values):
        if value is None:
            total = 0.0
            count = 0
            continue
        total += value
        count += 1
        if i >= window and values[i - window] is not None:
            total -= values[i - window]  # type: ignore[operator]
            count -= 1
        if count == window:
            out[i] = total / window
    return out


def apply_splits(bars: list[Bar], splits: list[tuple[str, float]]) -> list[Bar]:
    """Split-adjust OHLC down and volume up for splits strictly after each bar.

    `splits` items are (ex-date, ratio) with ratio = numerator/denominator.
    A 4-for-1 split has ratio 4. Bars on the ex-date are already post-split
    in Yahoo's as-traded OHLC, so they are not adjusted by that split.
    """
    splits = sorted(splits)
    adjusted: list[Bar] = []
    for bar in bars:
        factor = 1.0
        for ex_date, ratio in splits:
            if ex_date > bar.date:
                factor *= ratio
        if factor == 1.0:
            adjusted.append(bar)
            continue
        adjusted.append(
            Bar(
                date=bar.date,
                open=bar.open / factor,
                high=bar.high / factor,
                low=bar.low / factor,
                close=bar.close / factor,
                volume=bar.volume * factor,
            )
        )
    return adjusted


def ts_to_date(ts: int) -> str:
    return datetime.fromtimestamp(int(ts), tz=NY).date().isoformat()


def _split_date(event: dict, key: str) -> str:
    raw = event.get("date", key)
    if isinstance(raw, str) and len(raw) >= 10 and raw[4] == "-":
        return raw[:10]
    try:
        return ts_to_date(int(raw))
    except (TypeError, ValueError):
        return ts_to_date(int(key))


def fetch_yahoo_daily(symbol: str, session: requests.Session | None = None) -> tuple[list[Bar], list[float | None]]:
    """Split-adjusted daily bars as published by the chart API, plus adj_close.

    One `period1=0` response is capped near 14k rows and can start in 1970 even
    when `firstTradeDate` is earlier. When that happens, older years are requested
    in 8-year windows and prepended. Quote OHLC is already split-adjusted; split
    events are not applied again.
    """
    sess = session or requests.Session()
    now = int(time.time()) + 86400
    result = _yahoo_chart(sess, symbol, 0, now)
    bars, adj = _parse_yahoo_chart(result)
    first_trade = (result.get("meta") or {}).get("firstTradeDate")
    if not bars or not isinstance(first_trade, (int, float)):
        return bars, adj
    first_iso = ts_to_date(int(first_trade))
    if (date.fromisoformat(bars[0].date) - date.fromisoformat(first_iso)).days <= 20:
        return bars, adj
    older_bars: list[Bar] = []
    older_adj: list[float | None] = []
    cursor = int(first_trade)
    # Stop at the first day we already have so the tail is not downloaded twice.
    end_limit = int(datetime.fromisoformat(bars[0].date).replace(tzinfo=NY).timestamp())
    step = 8 * 365 * 24 * 3600
    while cursor < end_limit:
        nxt = min(end_limit, cursor + step)
        part = _yahoo_chart(sess, symbol, cursor, nxt)
        part_bars, part_adj = _parse_yahoo_chart(part)
        older_bars.extend(part_bars)
        older_adj.extend(part_adj)
        if nxt <= cursor:
            break
        cursor = nxt
        time.sleep(0.08)
    return _merge_bars(older_bars, older_adj, bars, adj)


def _yahoo_chart(session: requests.Session, symbol: str, start: int, end: int) -> dict:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{requests.utils.quote(symbol, safe='')}"
    response = _get(
        session,
        url,
        params={
            "period1": start,
            "period2": end,
            "interval": "1d",
            "events": "div|split",
            "includeAdjustedClose": "true",
        },
        headers=YAHOO_UA,
    )
    payload = response.json()
    result = (payload.get("chart") or {}).get("result") or [None]
    if not result[0]:
        raise RuntimeError(f"yahoo empty result for {symbol}")
    return result[0]


def _parse_yahoo_chart(result: dict) -> tuple[list[Bar], list[float | None]]:
    timestamps = result.get("timestamp") or []
    quote = (result.get("indicators") or {}).get("quote") or [{}]
    quote = quote[0]
    adj = ((result.get("indicators") or {}).get("adjclose") or [{}])[0].get("adjclose") or []
    bars: list[Bar] = []
    adj_out: list[float | None] = []
    seen: set[str] = set()
    for i, ts in enumerate(timestamps):
        close = (quote.get("close") or [None])[i] if quote.get("close") and i < len(quote["close"]) else None
        if close is None:
            continue
        iso = ts_to_date(ts)
        if iso in seen:
            continue
        seen.add(iso)
        opens = quote.get("open") or []
        highs = quote.get("high") or []
        lows = quote.get("low") or []
        volumes = quote.get("volume") or []
        open_ = opens[i] if i < len(opens) else None
        high = highs[i] if i < len(highs) else None
        low = lows[i] if i < len(lows) else None
        volume = volumes[i] if i < len(volumes) and volumes[i] is not None else 0
        bars.append(
            Bar(
                date=iso,
                open=float(open_ if open_ is not None else close),
                high=float(high if high is not None else close),
                low=float(low if low is not None else close),
                close=float(close),
                volume=float(volume),
            )
        )
        adj_out.append(float(adj[i]) if i < len(adj) and adj[i] is not None else None)
    return bars, adj_out


def _merge_bars(
    older: list[Bar],
    older_adj: list[float | None],
    newer: list[Bar],
    newer_adj: list[float | None],
) -> tuple[list[Bar], list[float | None]]:
    paired = list(zip(older, older_adj)) + list(zip(newer, newer_adj))
    paired.sort(key=lambda item: item[0].date)
    bars: list[Bar] = []
    adj: list[float | None] = []
    seen: set[str] = set()
    for bar, adj_close in paired:
        if bar.date in seen:
            continue
        seen.add(bar.date)
        bars.append(bar)
        adj.append(adj_close)
    return bars, adj


def fetch_nasdaq_daily(symbol: str, session: requests.Session | None = None) -> list[Bar]:
    sess = session or requests.Session()
    url = f"https://api.nasdaq.com/api/quote/{symbol}/chart"
    today = date.today().isoformat()
    bars: list[Bar] = []
    for asset in ("stocks", "etf"):
        response = _get(
            sess,
            url,
            params={"assetclass": asset, "fromdate": "1962-01-01", "todate": today},
            headers=NASDAQ_UA,
        )
        payload = response.json()
        chart = ((payload.get("data") or {}).get("chart")) or []
        if not chart:
            continue
        seen: set[str] = set()
        parsed: list[Bar] = []
        for point in chart:
            values = point.get("z") or {}
            raw_date = values.get("dateTime") or ""
            iso = _nasdaq_date(raw_date)
            if not iso or iso in seen:
                continue
            try:
                open_ = float(str(values.get("open")).replace(",", ""))
                high = float(str(values.get("high")).replace(",", ""))
                low = float(str(values.get("low")).replace(",", ""))
                close = float(str(values.get("close")).replace(",", ""))
            except (TypeError, ValueError):
                continue
            volume_raw = str(values.get("volume") or "0").replace(",", "")
            try:
                volume = float(volume_raw)
            except ValueError:
                volume = 0.0
            seen.add(iso)
            parsed.append(Bar(iso, open_, high, low, close, volume))
        parsed.sort(key=lambda bar: bar.date)
        if parsed:
            bars = parsed
            break
    return bars


def _nasdaq_date(text: str) -> str | None:
    text = text.strip()
    for fmt in ("%m/%d/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def probe_stooq(session: requests.Session | None = None) -> dict:
    """One request. Bulk CSV is expected to fail; we do not invent bars."""
    sess = session or requests.Session()
    try:
        response = sess.get(
            "https://stooq.com/q/d/l/",
            params={"s": "aapl.us", "i": "d"},
            headers={"User-Agent": YAHOO_UA["User-Agent"]},
            timeout=25,
        )
        sample = response.text[:120].replace("\n", " ")
        ok = response.status_code == 200 and response.text.startswith("Date,")
        return {"ok": ok, "status": response.status_code, "sample": sample}
    except requests.RequestException as exc:
        return {"ok": False, "status": None, "sample": str(exc)}


def _get(session: requests.Session, url: str, params: dict | None, headers: dict, timeout: int = 60) -> requests.Response:
    last: Exception | None = None
    for attempt in range(5):
        try:
            response = session.get(url, params=params, headers=headers, timeout=timeout)
            if response.status_code in (429, 500, 502, 503, 504):
                last = RuntimeError(f"HTTP {response.status_code} from {url}")
                time.sleep(2 ** attempt)
                continue
            response.raise_for_status()
            return response
        except requests.RequestException as exc:
            last = exc
            time.sleep(2 ** attempt)
    raise RuntimeError(f"GET failed after 5 attempts: {url}: {last}") from last


def assert_refresh_complete(new_count: int, old_count: int | None, label: str) -> None:
    """Refuse an empty or sharply shorter replacement so a truncated download cannot overwrite a good cache."""
    if new_count <= 0:
        raise RuntimeError(f"{label}: source returned no rows; existing file left unchanged")
    if old_count and new_count < int(old_count * 0.9):
        raise RuntimeError(
            f"{label}: refusing to replace {old_count} rows with {new_count} (under 90%); existing file left unchanged"
        )


def write_csv(path: Path, bars: list[Bar], adj: list[float | None] | None = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    try:
        with temporary.open("w", newline="") as handle:
            writer = csv.writer(handle)
            if adj is None:
                writer.writerow(["date", "open", "high", "low", "close", "volume"])
                for bar in bars:
                    writer.writerow(bar.as_row())
            else:
                writer.writerow(["date", "open", "high", "low", "close", "volume", "adj_close"])
                for bar, adj_close in zip(bars, adj):
                    writer.writerow(bar.as_row(adj_close))
        temporary.replace(path)
    finally:
        if temporary.exists():
            temporary.unlink()


def write_text_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    try:
        temporary.write_text(text)
        temporary.replace(path)
    finally:
        if temporary.exists():
            temporary.unlink()


def read_csv(path: Path) -> list[Bar]:
    if not path.exists():
        return []
    bars: list[Bar] = []
    with path.open() as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            bars.append(
                Bar(
                    date=row["date"],
                    open=float(row["open"]),
                    high=float(row["high"]),
                    low=float(row["low"]),
                    close=float(row["close"]),
                    volume=float(row["volume"] or 0),
                )
            )
    return bars


def median(values: Iterable[float]) -> float | None:
    data = sorted(values)
    if not data:
        return None
    mid = len(data) // 2
    if len(data) % 2:
        return data[mid]
    return (data[mid - 1] + data[mid]) / 2


def scale_ratio(left: list[Bar], right: list[Bar]) -> float | None:
    """Median of left.close / right.close on shared dates. 1.0 if close to 1."""
    right_map = {bar.date: bar.close for bar in right if bar.close}
    ratios = []
    for bar in left:
        other = right_map.get(bar.date)
        if other:
            ratios.append(bar.close / other)
    if len(ratios) < 20:
        return None
    mid = statistics.median(ratios)
    if abs(mid - 1) <= 0.02:
        return 1.0
    return float(mid)


def best_move_pair(
    weekly: list[Bar],
    start_ym: str,
    peak_ym: str,
    listed_gain: float,
    listed_weeks: float,
) -> dict | None:
    """Closest weekly low-to-high pair inside the two catalog months."""
    start_idx = [i for i, bar in enumerate(weekly) if bar.date[:7] == start_ym]
    peak_idx = [i for i, bar in enumerate(weekly) if bar.date[:7] == peak_ym]
    if not start_idx or not peak_idx:
        return None
    best: dict | None = None
    best_score = 1e18
    for i in start_idx:
        for j in peak_idx:
            if j <= i:
                continue
            start = weekly[i]
            peak = weekly[j]
            if start.low <= 0:
                continue
            gain = (peak.high / start.low - 1.0) * 100.0
            weeks = j - i
            gain_err = abs(gain - listed_gain) / max(abs(listed_gain), 1.0)
            week_err = abs(weeks - listed_weeks) / max(abs(listed_weeks), 1.0)
            score = gain_err + 0.5 * week_err
            if score < best_score:
                best_score = score
                best = {
                    "start_date": start.date,
                    "start_low": start.low,
                    "start_close": start.close,
                    "start_volume": start.volume,
                    "peak_date": peak.date,
                    "peak_high": peak.high,
                    "peak_close": peak.close,
                    "peak_volume": peak.volume,
                    "gain_pct": gain,
                    "weeks": weeks,
                    "start_index": i,
                    "peak_index": j,
                }
    return best


def classify_reproduction(computed_gain: float, listed_gain: float, computed_weeks: int, listed_weeks: float) -> tuple[str, str, str]:
    gain_diff = abs(computed_gain - listed_gain)
    gain_rel = gain_diff / max(abs(listed_gain), 1.0)
    if gain_diff <= 15 or gain_rel <= 0.05:
        gain_status = "pass"
    elif gain_diff <= 40 or gain_rel <= 0.12:
        gain_status = "warn"
    else:
        gain_status = "fail"
    week_diff = abs(computed_weeks - listed_weeks)
    if week_diff <= 3:
        week_status = "pass"
    elif week_diff <= 6:
        week_status = "warn"
    else:
        week_status = "fail"
    rank = {"pass": 0, "warn": 1, "fail": 2}
    badge = "pass" if rank[gain_status] == 0 and rank[week_status] == 0 else (
        "fail" if rank[gain_status] == 2 or rank[week_status] == 2 else "warn"
    )
    return badge, gain_status, week_status


def week_ma_distance(weekly: list[Bar], index: int, window: int) -> float | None:
    if index + 1 < window:
        return None
    closes = [bar.close for bar in weekly[index + 1 - window : index + 1]]
    average = sum(closes) / window
    if average == 0:
        return None
    return (weekly[index].close / average - 1.0) * 100.0


def prior_average_volume(weekly: list[Bar], index: int, window: int = 10) -> float | None:
    if index < window:
        return None
    return sum(bar.volume for bar in weekly[index - window : index]) / window


def source_diff_stats(
    yahoo: list[Bar],
    other: list[Bar],
    scale: float | None,
    start: str | None = None,
    end: str | None = None,
    threshold: float = 0.03,
) -> dict:
    other_map = {bar.date: bar.close for bar in other}
    factor = scale or 1.0
    diffs = []
    flagged = 0
    for bar in yahoo:
        if start and bar.date < start:
            continue
        if end and bar.date > end:
            continue
        other_close = other_map.get(bar.date)
        if not other_close or bar.close == 0:
            continue
        aligned = other_close * factor
        diff = (bar.close - aligned) / bar.close
        diffs.append(abs(diff))
        if abs(diff) > threshold:
            flagged += 1
    if len(diffs) < 10:
        return {"status": "no_overlap", "overlap_bars": len(diffs), "median_abs_pct": None, "flagged_bars": flagged, "threshold_pct": threshold * 100}
    mid = statistics.median(diffs) * 100
    share = flagged / len(diffs)
    if mid <= 1.5 and share <= 0.05:
        status = "pass"
    elif mid <= 4.0 and share <= 0.15:
        status = "warn"
    else:
        status = "fail"
    return {
        "status": status,
        "overlap_bars": len(diffs),
        "median_abs_pct": mid,
        "flagged_bars": flagged,
        "flagged_share": share,
        "threshold_pct": threshold * 100,
        "scale": factor,
    }


def chart_symbols(catalog: dict) -> list[str]:
    symbols = []
    seen = set()
    for item in catalog["items"]:
        ticker = (item.get("ticker_yahoo") or "").strip()
        if not ticker or item.get("data_coverage") == "none":
            continue
        if ticker not in seen:
            seen.add(ticker)
            symbols.append(ticker)
    return symbols


def overlay_allowed(symbol: str) -> bool:
    return symbol not in SUCCESSOR_TICKERS
