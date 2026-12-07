import type { Bar, Columns, EpsPoint, Readout, UserAnnotation } from "./types";

export function columnsToBars(columns: Columns): Bar[] {
  const bars: Bar[] = [];
  for (let i = 0; i < columns.date.length; i += 1) {
    bars.push({
      date: columns.date[i],
      open: columns.open[i],
      high: columns.high[i],
      low: columns.low[i],
      close: columns.close[i],
      volume: columns.volume[i],
    });
  }
  return bars;
}

/** Friday of the week containing `iso`. Matches scripts/marketlib.py friday_key. */
export function fridayKey(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const pythonWeekday = (utc.getUTCDay() + 6) % 7;
  utc.setUTCDate(utc.getUTCDate() + ((4 - pythonWeekday + 7) % 7));
  return utc.toISOString().slice(0, 10);
}

export function toWeekly(daily: Bar[]): Bar[] {
  const groups = new Map<string, Bar[]>();
  const order: string[] = [];
  for (const bar of daily) {
    const key = fridayKey(bar.date);
    const group = groups.get(key);
    if (!group) {
      groups.set(key, [bar]);
      order.push(key);
    } else {
      group.push(bar);
    }
  }
  return order.map((key) => {
    const group = groups.get(key)!;
    return {
      date: group[group.length - 1].date,
      open: group[0].open,
      high: Math.max(...group.map((bar) => bar.high)),
      low: Math.min(...group.map((bar) => bar.low)),
      close: group[group.length - 1].close,
      volume: group.reduce((sum, bar) => sum + bar.volume, 0),
    };
  });
}

export function sma(values: number[], window: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let total = 0;
  for (let i = 0; i < values.length; i += 1) {
    total += values[i];
    if (i >= window) total -= values[i - window];
    if (i >= window - 1) out[i] = total / window;
  }
  return out;
}

export function priorAverage(values: number[], index: number, window: number): number | null {
  if (index < window) return null;
  let total = 0;
  for (let i = index - window; i < index; i += 1) total += values[i];
  return total / window;
}

export function rsRatios(bars: Bar[], indexDates: string[], indexCloses: number[]): (number | null)[] {
  const out: (number | null)[] = [];
  let pointer = 0;
  for (const bar of bars) {
    while (pointer + 1 < indexDates.length && indexDates[pointer + 1] <= bar.date) pointer += 1;
    if (!indexDates.length || indexDates[pointer] > bar.date || !indexCloses[pointer]) {
      out.push(null);
      continue;
    }
    out.push(bar.close / indexCloses[pointer]);
  }
  return out;
}

export function indexTo100(values: (number | null)[]): (number | null)[] {
  const first = values.find((value) => value != null && value !== 0);
  if (first == null) return values.map(() => null);
  return values.map((value) => (value == null ? null : (value / first) * 100));
}

export function newHighFlags(values: (number | null)[], lookback: number): boolean[] {
  const flags = values.map(() => false);
  for (let i = lookback; i < values.length; i += 1) {
    const value = values[i];
    if (value == null) continue;
    let max = -Infinity;
    let complete = true;
    for (let k = i - lookback; k < i; k += 1) {
      const prior = values[k];
      if (prior == null) {
        complete = false;
        break;
      }
      if (prior > max) max = prior;
    }
    if (complete && value > max) flags[i] = true;
  }
  return flags;
}

export function nearestIndex(dates: string[], target: string): number {
  if (!dates.length) return -1;
  let lo = 0;
  let hi = dates.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  const right = Math.min(dates.length - 1, Math.max(0, lo));
  const left = Math.max(0, right - 1);
  const leftDelta = Math.abs(dateDiff(dates[left], target));
  const rightDelta = Math.abs(dateDiff(dates[right], target));
  return leftDelta <= rightDelta ? left : right;
}

function dateDiff(a: string, b: string): number {
  return Date.parse(a) - Date.parse(b);
}

export function lastWeekIndex(weeklyDates: string[], cursor: string): number {
  let lo = 0;
  let hi = weeklyDates.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (weeklyDates[mid] <= cursor) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

export function latestEps(points: EpsPoint[], cursor: string): EpsPoint | null {
  let best: EpsPoint | null = null;
  let bestKey = "";
  for (const point of points) {
    const known = point.filed || "";
    if (!known || known > cursor) continue;
    if (known >= bestKey) {
      best = point;
      bestKey = known;
    }
  }
  return best;
}

export type SeriesBundle = {
  daily: Bar[];
  weekly: Bar[];
  otherDaily: Bar[];
  otherWeekly: Bar[];
  scale: number;
  eps: EpsPoint[];
  rsDailyRaw: (number | null)[];
  rsWeeklyRaw: (number | null)[];
  rsDailyIx: (number | null)[];
  rsWeeklyIx: (number | null)[];
  rsDailyHigh: boolean[];
  rsWeeklyHigh: boolean[];
  ma10w: (number | null)[];
  ma40w: (number | null)[];
  ma10d: (number | null)[];
  ma21d: (number | null)[];
  ma50d: (number | null)[];
  ma200d: (number | null)[];
};

export function buildBundle(
  daily: Bar[],
  otherDaily: Bar[],
  scale: number | null,
  indexDates: string[],
  indexCloses: number[],
  eps: EpsPoint[],
): SeriesBundle {
  const weekly = toWeekly(daily);
  const otherWeekly = otherDaily.length ? toWeekly(otherDaily) : [];
  const rsDailyRaw = rsRatios(daily, indexDates, indexCloses);
  const rsWeeklyRaw = rsRatios(weekly, indexDates, indexCloses);
  const closesW = weekly.map((bar) => bar.close);
  const closesD = daily.map((bar) => bar.close);
  return {
    daily,
    weekly,
    otherDaily,
    otherWeekly,
    scale: scale && scale > 0 ? scale : 1,
    eps,
    rsDailyRaw,
    rsWeeklyRaw,
    rsDailyIx: indexTo100(rsDailyRaw),
    rsWeeklyIx: indexTo100(rsWeeklyRaw),
    rsDailyHigh: newHighFlags(rsDailyRaw, 252),
    rsWeeklyHigh: newHighFlags(rsWeeklyRaw, 52),
    ma10w: sma(closesW, 10),
    ma40w: sma(closesW, 40),
    ma10d: sma(closesD, 10),
    ma21d: sma(closesD, 21),
    ma50d: sma(closesD, 50),
    ma200d: sma(closesD, 200),
  };
}

export function otherCloseOn(bars: Bar[], date: string): number | null {
  const index = bars.findIndex((bar) => bar.date === date);
  return index >= 0 ? bars[index].close : null;
}

export function makeReadout(bundle: SeriesBundle, interval: "W" | "D", index: number, thresholdPct: number, useScale: boolean): Readout | null {
  const series = interval === "W" ? bundle.weekly : bundle.daily;
  const bar = series[index];
  if (!bar) return null;
  const volumes = series.map((item) => item.volume);
  const primaryWindow = interval === "W" ? 10 : 50;
  const primaryAvg = priorAverage(volumes, index, primaryWindow);
  const volVsPrimary = primaryAvg ? (bar.volume / primaryAvg - 1) * 100 : null;
  const dailyIndex = interval === "D" ? index : nearestIndex(bundle.daily.map((item) => item.date), bar.date);
  const dailyBar = bundle.daily[dailyIndex];
  const volVs50 = dailyBar
    ? (() => {
        const avg = priorAverage(bundle.daily.map((item) => item.volume), dailyIndex, 50);
        return avg ? (dailyBar.volume / avg - 1) * 100 : null;
      })()
    : null;
  const weekIndex = interval === "W" ? index : lastWeekIndex(bundle.weekly.map((item) => item.date), bar.date);
  const weekBar = weekIndex >= 0 ? bundle.weekly[weekIndex] : null;
  const volVs10w = weekBar
    ? (() => {
        const avg = priorAverage(bundle.weekly.map((item) => item.volume), weekIndex, 10);
        return avg ? (weekBar.volume / avg - 1) * 100 : null;
      })()
    : null;
  const dist = (ma: (number | null)[], idx: number, close: number) => {
    const value = ma[idx];
    if (value == null || value === 0) return null;
    return (close / value - 1) * 100;
  };
  const otherSeries = interval === "W" ? bundle.otherWeekly : bundle.otherDaily;
  const other = otherCloseOn(otherSeries, bar.date);
  const factor = useScale ? bundle.scale : 1;
  const rawDiffPct = other ? ((bar.close - other) / bar.close) * 100 : null;
  const alignedDiffPct = other ? ((bar.close - other * factor) / bar.close) * 100 : null;
  const rsRaw = interval === "W" ? bundle.rsWeeklyRaw[index] : bundle.rsDailyRaw[index];
  const rsIndexed = interval === "W" ? bundle.rsWeeklyIx[index] : bundle.rsDailyIx[index];
  const rsNewHigh = interval === "W" ? bundle.rsWeeklyHigh[index] : bundle.rsDailyHigh[index];
  return {
    date: bar.date,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
    volVsPrimary,
    primaryLabel: interval === "W" ? "10주 평균 대비" : "50일 평균 대비",
    volVs50,
    volVs10w,
    dist10w: weekIndex >= 0 && weekBar ? dist(bundle.ma10w, weekIndex, interval === "W" ? bar.close : bar.close) : null,
    dist40w: weekIndex >= 0 ? dist(bundle.ma40w, weekIndex, bar.close) : null,
    distDaily:
      interval === "D"
        ? [
            { label: "10일", value: dist(bundle.ma10d, index, bar.close) },
            { label: "21일", value: dist(bundle.ma21d, index, bar.close) },
            { label: "50일", value: dist(bundle.ma50d, index, bar.close) },
            { label: "200일", value: dist(bundle.ma200d, index, bar.close) },
          ]
        : [],
    rsRaw: rsRaw ?? null,
    rsIndexed: rsIndexed ?? null,
    rsNewHigh,
    eps: latestEps(bundle.eps, bar.date),
    yahooClose: bar.close,
    otherClose: other,
    rawDiffPct,
    alignedDiffPct,
    flagged: alignedDiffPct != null && Math.abs(alignedDiffPct) > thresholdPct,
  };
}

export type Check = { id: string; status: "pass" | "warn" | "fail" | "na"; detail: string };

export function checkUserAnnotation(daily: Bar[], annotation: UserAnnotation): Check[] {
  const checks: Check[] = [];
  const pivot = annotation.pivot_price;
  const breakout = annotation.breakout_date;
  if (pivot == null || !breakout) {
    checks.push({ id: "pivot", status: "na", detail: "피벗 또는 돌파일이 없어 돌파 검증을 건너뜁니다." });
    return checks;
  }
  const index = daily.findIndex((bar) => bar.date === breakout);
  if (index < 0) {
    checks.push({ id: "pivot", status: "fail", detail: "돌파일이 가격 데이터에 없습니다." });
    return checks;
  }
  const bar = daily[index];
  checks.push({
    id: "pivot_cross",
    status: bar.high >= pivot * 0.999 ? "pass" : "fail",
    detail: `돌파일 고가 ${bar.high.toFixed(4)} / 피벗 ${pivot.toFixed(4)}`,
  });
  const avg = priorAverage(daily.map((item) => item.volume), index, 50);
  if (avg) {
    const surge = (bar.volume / avg - 1) * 100;
    checks.push({
      id: "volume",
      status: surge >= 40 ? "pass" : "warn",
      detail: `돌파일 거래량 ${surge.toFixed(1)}% vs 직전 50일 평균 (+40% 미만이면 주의)`,
    });
  }
  if (annotation.base_start && annotation.base_end) {
    const slice = daily.filter((item) => item.date >= annotation.base_start! && item.date <= annotation.base_end!);
    if (slice.length) {
      const high = Math.max(...slice.map((item) => item.high));
      const low = Math.min(...slice.map((item) => item.low));
      const depth = high ? ((high - low) / high) * 100 : 0;
      const weeks = new Set(slice.map((item) => fridayKey(item.date))).size;
      checks.push({
        id: "base",
        status: "pass",
        detail: `구간 깊이 ${depth.toFixed(1)}%, 길이 ${weeks}주 (우리 계산, 주장 수치 없음)`,
      });
    }
  }
  if (annotation.peak_date) {
    const until = daily.filter((item) => item.date >= breakout && item.date <= annotation.peak_date!);
    if (until.length && pivot) {
      const peak = Math.max(...until.map((item) => item.high));
      checks.push({
        id: "gain",
        status: "pass",
        detail: `피벗 대비 고점 ${(peak / pivot - 1) * 100 >= 0 ? "+" : ""}${((peak / pivot - 1) * 100).toFixed(1)}% (우리 계산)`,
      });
    }
  }
  return checks;
}

export function baseRange(daily: Bar[], start?: string, end?: string): { low: number; high: number } | null {
  if (!start || !end) return null;
  const slice = daily.filter((bar) => bar.date >= start && bar.date <= end);
  if (!slice.length) return null;
  return {
    low: Math.min(...slice.map((bar) => bar.low)),
    high: Math.max(...slice.map((bar) => bar.high)),
  };
}
