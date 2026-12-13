import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  createSeriesMarkers,
  customSeriesDefaultOptions,
  type CandlestickData,
  type CustomData,
  type CustomSeriesOptions,
  type CustomSeriesWhitespaceData,
  type IChartApi,
  type ICustomSeriesPaneRenderer,
  type ICustomSeriesPaneView,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesApi,
  type ISeriesPrimitive,
  type LineData,
  type Logical,
  type MouseEventParams,
  type PaneRendererCustomData,
  type PriceToCoordinateConverter,
  type SeriesAttachedParameter,
  type SeriesMarker,
  type Time,
} from "lightweight-charts";
import type { Bar, Readout, UserAnnotation } from "./types";
import { baseRange, makeReadout, type SeriesBundle } from "./indicators";

const UP = "#c44536";
const DOWN = "#2a6f97";
const PAPER = "#fbf8f2";
const INK = "#1b1714";

export type MoveBox = { start: string; end: string; low: number; high: number } | null;

type HlcPoint = CustomData<Time> & {
  open: number;
  high: number;
  low: number;
  close: number;
  flag?: boolean;
};

interface HlcOptions extends CustomSeriesOptions {
  upColor: string;
  downColor: string;
  flagColor: string;
}

class HlcRenderer implements ICustomSeriesPaneRenderer {
  private data: PaneRendererCustomData<Time, HlcPoint> | null = null;
  private options: HlcOptions | null = null;

  update(data: PaneRendererCustomData<Time, HlcPoint>, options: HlcOptions): void {
    this.data = data;
    this.options = options;
  }

  draw(target: { useBitmapCoordinateSpace: (fn: (scope: { context: CanvasRenderingContext2D; horizontalPixelRatio: number; verticalPixelRatio: number }) => void) => void }, priceConverter: PriceToCoordinateConverter): void {
    const data = this.data;
    const options = this.options;
    if (!data || !options) return;
    target.useBitmapCoordinateSpace((scope) => {
      const ctx = scope.context;
      const hr = scope.horizontalPixelRatio;
      const vr = scope.verticalPixelRatio;
      const range = data.visibleRange;
      if (!range) return;
      const tick = Math.max(hr * 3, Math.min(data.barSpacing * 0.55 * hr, 10 * hr));
      ctx.lineWidth = Math.max(2, Math.round(hr * 1.7));
      ctx.lineCap = "butt";
      for (let i = range.from; i < range.to; i += 1) {
        const item = data.bars[i];
        const high = priceConverter(item.originalData.high);
        const low = priceConverter(item.originalData.low);
        const close = priceConverter(item.originalData.close);
        if (high == null || low == null || close == null) continue;
        const prev = i > 0 ? data.bars[i - 1].originalData.close : item.originalData.open;
        const up = item.originalData.close >= prev;
        ctx.strokeStyle = up ? options.upColor : options.downColor;
        const x = Math.round(item.x * hr);
        ctx.beginPath();
        ctx.moveTo(x, Math.round(high * vr));
        ctx.lineTo(x, Math.round(low * vr));
        const y = Math.round(close * vr);
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.round(tick), y);
        ctx.stroke();
        if (item.originalData.flag) {
          ctx.fillStyle = options.flagColor;
          const size = Math.max(2 * hr, 3 * hr);
          ctx.fillRect(x - size / 2, Math.round(low * vr) + 3 * vr, size, size);
        }
      }
    });
  }
}

class HlcSeries implements ICustomSeriesPaneView<Time, HlcPoint, HlcOptions> {
  private rendererImpl = new HlcRenderer();

  renderer(): ICustomSeriesPaneRenderer {
    return this.rendererImpl;
  }

  update(data: PaneRendererCustomData<Time, HlcPoint>, options: HlcOptions): void {
    this.rendererImpl.update(data, options);
  }

  priceValueBuilder(plotRow: HlcPoint): number[] {
    return [plotRow.high, plotRow.low, plotRow.close];
  }

  isWhitespace(data: HlcPoint | CustomSeriesWhitespaceData<Time>): data is CustomSeriesWhitespaceData<Time> {
    return (data as HlcPoint).close === undefined;
  }

  defaultOptions(): HlcOptions {
    return {
      ...customSeriesDefaultOptions,
      upColor: UP,
      downColor: DOWN,
      flagColor: "#c2410c",
    };
  }

  conflationReducer(item1: { data: HlcPoint }, item2: { data: HlcPoint }): HlcPoint {
    return {
      time: item2.data.time,
      open: item1.data.open,
      high: Math.max(item1.data.high, item2.data.high),
      low: Math.min(item1.data.low, item2.data.low),
      close: item2.data.close,
      flag: Boolean(item1.data.flag || item2.data.flag),
    };
  }
}

type Box = { x1: number; x2: number; y1: number; y2: number; color: string; dashed?: boolean };

class OverlayRenderer implements IPrimitivePaneRenderer {
  constructor(private boxes: Box[], private lines: { x1: number; x2: number; y: number; color: string }[], private opacity: number) {}

  draw(target: { useBitmapCoordinateSpace: (fn: (scope: { context: CanvasRenderingContext2D; horizontalPixelRatio: number; verticalPixelRatio: number; bitmapSize: { height: number } }) => void) => void }): void {
    target.useBitmapCoordinateSpace((scope) => {
      const ctx = scope.context;
      const hr = scope.horizontalPixelRatio;
      const vr = scope.verticalPixelRatio;
      const alpha = Math.max(0, Math.min(1, this.opacity));
      for (const box of this.boxes) {
        const left = Math.round(Math.min(box.x1, box.x2) * hr);
        const right = Math.round(Math.max(box.x1, box.x2) * hr);
        ctx.fillStyle = box.color.replace("ALPHA", String(0.14 * alpha));
        ctx.fillRect(left, 0, Math.max(1, right - left), scope.bitmapSize.height);
        if (box.y1 != null && box.y2 != null) {
          ctx.strokeStyle = box.color.replace("ALPHA", String(0.85 * alpha));
          ctx.lineWidth = hr;
          ctx.setLineDash(box.dashed ? [4 * hr, 3 * hr] : []);
          ctx.beginPath();
          ctx.moveTo(left, Math.round(box.y1 * vr));
          ctx.lineTo(right, Math.round(box.y1 * vr));
          ctx.moveTo(left, Math.round(box.y2 * vr));
          ctx.lineTo(right, Math.round(box.y2 * vr));
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      for (const line of this.lines) {
        ctx.strokeStyle = line.color.replace("ALPHA", String(0.9 * alpha));
        ctx.lineWidth = hr;
        ctx.setLineDash([5 * hr, 4 * hr]);
        ctx.beginPath();
        ctx.moveTo(Math.round(line.x1 * hr), Math.round(line.y * vr));
        ctx.lineTo(Math.round(line.x2 * hr), Math.round(line.y * vr));
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });
  }
}

class OverlayPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Custom" | "Candlestick", Time> | null = null;
  private view: IPrimitivePaneView;
  private boxes: Box[] = [];
  private lines: { x1: number; x2: number; y: number; color: string }[] = [];
  opacity = 1;
  move: MoveBox = null;
  annotation: UserAnnotation | null = null;
  daily: Bar[] = [];
  bars: Bar[] = [];

  constructor() {
    const self = this;
    this.view = {
      zOrder: () => "bottom",
      renderer: () => new OverlayRenderer(self.boxes, self.lines, self.opacity),
    };
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series as ISeriesApi<"Custom" | "Candlestick", Time>;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
  }

  updateAllViews(): void {
    this.boxes = [];
    this.lines = [];
    if (!this.chart || !this.series) return;
    const timeScale = this.chart.timeScale();
    const xOf = (iso: string) => {
      const exact = timeScale.timeToCoordinate(iso as Time);
      if (exact != null) return exact;
      const near = this.bars.find((bar) => bar.date >= iso) || this.bars[this.bars.length - 1];
      return near ? timeScale.timeToCoordinate(near.date as Time) : null;
    };
    if (this.move) {
      const x1 = xOf(this.move.start);
      const x2 = xOf(this.move.end);
      const yLow = this.series.priceToCoordinate(this.move.low);
      const yHigh = this.series.priceToCoordinate(this.move.high);
      if (x1 != null && x2 != null && yLow != null && yHigh != null) {
        this.boxes.push({ x1, x2, y1: yHigh, y2: yLow, color: "rgba(31, 107, 69, ALPHA)", dashed: true });
      }
    }
    const ann = this.annotation;
    if (!ann) return;
    const range = baseRange(this.daily, ann.base_start, ann.base_end);
    if (ann.base_start && ann.base_end && range) {
      const x1 = xOf(ann.base_start);
      const x2 = xOf(ann.base_end);
      const y1 = this.series.priceToCoordinate(range.high);
      const y2 = this.series.priceToCoordinate(range.low);
      if (x1 != null && x2 != null && y1 != null && y2 != null) {
        this.boxes.push({ x1, x2, y1, y2, color: "rgba(42, 111, 151, ALPHA)", dashed: false });
      }
    }
    if (ann.pivot_price && ann.breakout_date) {
      const x1 = xOf(ann.base_start || ann.breakout_date);
      const x2 = xOf(ann.peak_date || ann.breakout_date);
      const y = this.series.priceToCoordinate(ann.pivot_price);
      const yTop = this.series.priceToCoordinate(ann.pivot_price * 1.05);
      if (x1 != null && x2 != null && y != null) {
        this.lines.push({ x1, x2: x2 ?? x1, y, color: "rgba(154, 52, 18, ALPHA)" });
      }
      if (x1 != null && x2 != null && y != null && yTop != null) {
        this.boxes.push({
          x1: xOf(ann.breakout_date) ?? x1,
          x2,
          y1: yTop,
          y2: y,
          color: "rgba(154, 52, 18, ALPHA)",
          dashed: true,
        });
      }
    }
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }
}

export type ImageGeom = {
  url: string;
  opacity: number;
  hidden: boolean;
  move: boolean;
  baseT0: string;
  baseT1: string;
  /** Top of the seeded box, as a fraction of the chart height. */
  baseTop: number;
  /** Height of the seeded box, as a fraction of the chart height. */
  baseHeight: number;
  scaleX: number;
  scaleY: number;
  /** Horizontal shift in bar-index units. Pixel width stays constant across weekends. */
  panIndex: number;
  /** Vertical shift as a fraction of the chart height. */
  panY: number;
  baseI0: number;
  baseI1: number;
  /** Set after the user moves or resizes, so a weekly/daily switch keeps that placement. */
  userPlaced: boolean;
  placedT0: string;
  placedT1: string;
  placedTop: number;
  placedHeight: number;
};

type PlacedBox = { i0: number; i1: number; top: number; height: number };

function resolvedImage(geom: ImageGeom): PlacedBox {
  const mid = (geom.baseI0 + geom.baseI1) / 2 + geom.panIndex;
  const half = (Math.abs(geom.baseI1 - geom.baseI0) / 2) * geom.scaleX;
  const height = Math.max(0.02, geom.baseHeight * geom.scaleY);
  const top = geom.baseTop + (geom.baseHeight - height) / 2 + geom.panY;
  return { i0: mid - half, i1: mid + half, top, height };
}

function writeResolved(geom: ImageGeom, i0: number, i1: number, topFrac: number, heightFrac: number): void {
  const baseMid = (geom.baseI0 + geom.baseI1) / 2;
  const baseHalf = Math.max(1e-6, Math.abs(geom.baseI1 - geom.baseI0) / 2);
  geom.panIndex = (i0 + i1) / 2 - baseMid;
  geom.scaleX = Math.min(8, Math.max(0.08, Math.abs(i1 - i0) / 2 / baseHalf));
  const baseH = Math.max(0.02, geom.baseHeight);
  geom.scaleY = Math.min(8, Math.max(0.08, heightFrac / baseH));
  geom.panY = topFrac - (geom.baseTop + (baseH - baseH * geom.scaleY) / 2);
}

type HandleKind = "move" | "n" | "s" | "e" | "w" | "nw" | "ne" | "se" | "sw";

function dateForIndex(index: number, dates: string[]): string {
  if (!dates.length) return "";
  const at = (i: number) => Date.parse(`${dates[Math.max(0, Math.min(dates.length - 1, i))]}T00:00:00Z`);
  if (index <= 0) {
    const span = dates.length > 1 ? at(1) - at(0) : 86400000;
    return new Date(at(0) + index * (span || 86400000)).toISOString().slice(0, 10);
  }
  const last = dates.length - 1;
  if (index >= last) {
    const span = last > 0 ? at(last) - at(last - 1) : 86400000;
    return new Date(at(last) + (index - last) * (span || 86400000)).toISOString().slice(0, 10);
  }
  const lo = Math.floor(index);
  return new Date(at(lo) + (index - lo) * (at(lo + 1) - at(lo))).toISOString().slice(0, 10);
}

function indexForDate(iso: string, dates: string[]): number {
  if (!dates.length) return 0;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  const at = (i: number) => Date.parse(`${dates[i]}T00:00:00Z`);
  if (dates.length === 1 || ms <= at(0)) {
    const span = dates.length > 1 ? at(1) - at(0) : 86400000;
    return (ms - at(0)) / (span || 1);
  }
  const last = dates.length - 1;
  if (ms >= at(last)) {
    const span = at(last) - at(last - 1) || 86400000;
    return last + (ms - at(last)) / span;
  }
  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (at(mid) <= ms) lo = mid;
    else hi = mid;
  }
  return lo + (ms - at(lo)) / (at(hi) - at(lo) || 1);
}

function logicalX(chart: IChartApi, index: number): number | null {
  if (!Number.isFinite(index)) return null;
  const scale = chart.timeScale();
  // lightweight-charts indexToCoordinate returns 0 unless the index is an integer.
  const i0 = Math.floor(index);
  const x0 = scale.logicalToCoordinate(i0 as Logical);
  const frac = index - i0;
  if (frac === 0) return x0;
  const x1 = scale.logicalToCoordinate((i0 + 1) as Logical);
  if (x0 == null || x1 == null) return x0 ?? x1;
  return x0 + (x1 - x0) * frac;
}

export type ChartHandles = {
  setCursorListener: (fn: (readout: Readout | null) => void) => void;
  step: (delta: number) => void;
  zoom: (factor: number) => void;
  pan: (bars: number) => void;
  setRange: (from: string, to: string) => void;
  setOpacity: (compare: number, annotation: number) => void;
  setThreshold: (pct: number) => void;
  setUseScale: (on: boolean) => void;
  setShowRs: (on: boolean) => void;
  setShowCompare: (on: boolean) => void;
  setLocalImage: (geom: ImageGeom | null) => void;
  localImage: () => ImageGeom | null;
  destroy: () => void;
};

export function mountChart(
  container: HTMLElement,
  bundle: SeriesBundle,
  interval: "W" | "D",
  style: "hlc" | "candle",
  move: MoveBox,
  annotation: UserAnnotation | null,
  options: {
    compareOpacity: number;
    annotationOpacity: number;
    threshold: number;
    useScale: boolean;
    showRs: boolean;
    showCompare: boolean;
    localImage: ImageGeom | null;
    onLocalImage?: (geom: ImageGeom) => void;
  },
): ChartHandles {
  const series = interval === "W" ? bundle.weekly : bundle.daily;
  const other = interval === "W" ? bundle.otherWeekly : bundle.otherDaily;
  const otherMap = new Map(other.map((bar) => [bar.date, bar.close]));
  const factor = options.useScale ? bundle.scale : 1;
  const flagged = new Set<string>();
  if (options.showCompare) {
    for (const bar of series) {
      const alt = otherMap.get(bar.date);
      if (!alt || !bar.close) continue;
      const diff = Math.abs((bar.close - alt * factor) / bar.close) * 100;
      if (diff > options.threshold) flagged.add(bar.date);
    }
  }

  const chart = createChart(container, {
    width: container.clientWidth || 900,
    height: container.clientHeight || 520,
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: PAPER },
      textColor: INK,
      fontFamily: '"Noto Sans KR", "WenQuanYi Micro Hei", "IBM Plex Sans", sans-serif',
      fontSize: 12,
    },
    grid: { vertLines: { color: "#ece4d6" }, horzLines: { color: "#ece4d6" } },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: INK, width: 1, labelBackgroundColor: INK },
      horzLine: { color: "#8a8178", labelBackgroundColor: INK },
    },
    rightPriceScale: { borderColor: "#d9d0c3" },
    timeScale: { borderColor: "#d9d0c3", rightOffset: 6 },
    handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
  });
  const volumePane = chart.addPane();
  const rsPane = chart.addPane();
  chart.panes()[0].setStretchFactor(3.2);
  volumePane.setStretchFactor(1);
  rsPane.setStretchFactor(0.85);

  const hlc = new HlcSeries();
  const price: ISeriesApi<"Custom" | "Candlestick", Time> =
    interval === "D" && style === "candle"
      ? chart.addSeries(CandlestickSeries, {
          upColor: UP,
          downColor: DOWN,
          borderUpColor: UP,
          borderDownColor: DOWN,
          wickUpColor: UP,
          wickDownColor: DOWN,
          priceLineVisible: true,
        })
      : chart.addCustomSeries(hlc, { upColor: UP, downColor: DOWN, flagColor: "#c2410c", priceLineVisible: true });

  const hlcData: HlcPoint[] = series.map((bar) => ({
    time: bar.date as Time,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    flag: flagged.has(bar.date),
  }));
  if (interval === "D" && style === "candle") {
    const candles: CandlestickData<Time>[] = series.map((bar) => ({
      time: bar.date as Time,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
    }));
    price.setData(candles);
    createSeriesMarkers(
      price,
      series
        .filter((bar) => flagged.has(bar.date))
        .map((bar) => ({ time: bar.date as Time, position: "belowBar" as const, color: "#c2410c", shape: "square" as const, size: 0.5 })),
      { autoScale: false },
    );
  } else {
    (price as ISeriesApi<"Custom", Time>).setData(hlcData);
  }

  const mas =
    interval === "W"
      ? [
          { values: bundle.ma10w, color: "#c47b2b", title: "10주" },
          { values: bundle.ma40w, color: "#6b3fa0", title: "40주" },
        ]
      : [
          { values: bundle.ma10d, color: "#c47b2b", title: "10일" },
          { values: bundle.ma21d, color: "#5c6b73", title: "21일" },
          { values: bundle.ma50d, color: "#1f6b45", title: "50일" },
          { values: bundle.ma200d, color: "#6b3fa0", title: "200일" },
        ];
  for (const ma of mas) {
    const line = chart.addSeries(LineSeries, {
      color: ma.color,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      title: ma.title,
    });
    const data: LineData<Time>[] = [];
    series.forEach((bar, i) => {
      const value = ma.values[i];
      if (value != null) data.push({ time: bar.date as Time, value });
    });
    line.setData(data);
  }

  const rsValues = interval === "W" ? bundle.rsWeeklyIx : bundle.rsDailyIx;
  const rsHigh = interval === "W" ? bundle.rsWeeklyHigh : bundle.rsDailyHigh;
  const rs = rsPane.addSeries(LineSeries, {
    color: "#1f6b45",
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: true,
    title: "RS",
    visible: options.showRs,
  });
  const rsData: LineData<Time>[] = [];
  series.forEach((bar, i) => {
    const value = rsValues[i];
    if (value != null) rsData.push({ time: bar.date as Time, value });
  });
  rs.setData(rsData);
  const markers: SeriesMarker<Time>[] = [];
  if (options.showRs) {
    series.forEach((bar, i) => {
      if (!rsHigh[i]) return;
      markers.push({ time: bar.date as Time, position: "aboveBar", color: "#1f6b45", shape: "circle", size: 0.4 });
    });
  }
  const markerApi = createSeriesMarkers(rs, markers, { autoScale: false });

  let compare: ISeriesApi<"Line", Time> | null = null;
  if (options.showCompare && other.length) {
    compare = chart.addSeries(LineSeries, {
      color: rgba("#0f766e", options.compareOpacity),
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      title: "Nasdaq",
    });
    const data: LineData<Time>[] = [];
    for (const bar of series) {
      const alt = otherMap.get(bar.date);
      if (alt != null) data.push({ time: bar.date as Time, value: alt * factor });
    }
    compare.setData(data);
  }

  const vol = volumePane.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false });
  vol.setData(
    series.map((bar, i) => {
      const prev = i > 0 ? series[i - 1].close : bar.open;
      return { time: bar.date as Time, value: bar.volume, color: bar.close >= prev ? "rgba(196,69,54,0.75)" : "rgba(42,111,151,0.75)" };
    }),
  );
  const volMa = volumePane.addSeries(LineSeries, {
    color: "#8a8175",
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false,
    title: interval === "W" ? "10주 평균" : "50일 평균",
  });
  const volWindow = interval === "W" ? 10 : 50;
  const volValues = series.map((bar) => bar.volume);
  const volLine: LineData<Time>[] = [];
  for (let i = volWindow - 1; i < series.length; i += 1) {
    let total = 0;
    for (let k = i - volWindow + 1; k <= i; k += 1) total += volValues[k];
    volLine.push({ time: series[i].date as Time, value: total / volWindow });
  }
  volMa.setData(volLine);

  const overlay = new OverlayPrimitive();
  overlay.opacity = options.annotationOpacity;
  overlay.move = move;
  overlay.annotation = annotation;
  overlay.daily = bundle.daily;
  overlay.bars = series;
  price.attachPrimitive(overlay);

  if (getComputedStyle(container).position === "static") container.style.position = "relative";
  const layer = document.createElement("div");
  layer.className = "local-overlay";
  let img = document.createElement("img");
  img.className = "local-overlay-img";
  img.alt = "";
  img.draggable = false;
  const frame = document.createElement("div");
  frame.className = "local-overlay-frame";
  const handleKinds: HandleKind[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  for (const kind of handleKinds) {
    const handle = document.createElement("div");
    handle.className = `local-overlay-handle ${kind}`;
    handle.dataset.kind = kind;
    frame.appendChild(handle);
  }
  layer.append(img, frame);
  container.appendChild(layer);

  let geom: ImageGeom | null = null;
  let shownUrl = "";
  const seriesDates = series.map((bar) => bar.date);

  const rememberPlacement = () => {
    if (!geom?.userPlaced) return;
    const box = resolvedImage(geom);
    geom.placedT0 = dateForIndex(box.i0, seriesDates);
    geom.placedT1 = dateForIndex(box.i1, seriesDates);
    geom.placedTop = box.top;
    geom.placedHeight = box.height;
  };

  const restorePlaced = (target: ImageGeom) => {
    const i0 = indexForDate(target.placedT0, seriesDates);
    const i1 = indexForDate(target.placedT1, seriesDates);
    target.baseI0 = Math.min(i0, i1);
    target.baseI1 = Math.max(i0, i1);
    target.panIndex = 0;
    target.scaleX = 1;
    target.baseTop = target.placedTop;
    target.baseHeight = Math.max(0.02, target.placedHeight);
    target.panY = 0;
    target.scaleY = 1;
    target.baseT0 = target.placedT0;
    target.baseT1 = target.placedT1;
  };

  const seedImage = (target: ImageGeom): ImageGeom => {
    const range = chart.timeScale().getVisibleLogicalRange();
    const from = range ? Math.max(0, Math.floor(range.from)) : Math.max(0, series.length - 80);
    const to = range ? Math.min(series.length - 1, Math.ceil(range.to)) : series.length - 1;
    const left = Math.min(from, series.length - 1);
    const right = Math.max(0, Math.min(to, series.length - 1));
    target.baseT0 = series[Math.min(left, right)].date;
    target.baseT1 = series[Math.max(left, right)].date;
    const visible = chart.timeScale().getVisibleLogicalRange();
    target.baseI0 = visible ? visible.from : left;
    target.baseI1 = visible ? visible.to : right;
    const total = Math.max(1, container.clientHeight);
    const priceH = chart.panes()[0]?.getHeight() || total * 0.62;
    const inset = 8;
    target.baseTop = inset / total;
    target.baseHeight = Math.max(0.08, (priceH - inset * 2) / total);
    target.panIndex = 0;
    target.panY = 0;
    if (!target.scaleX) target.scaleX = 0.72;
    if (!target.scaleY) target.scaleY = 0.72;
    return target;
  };

  const barSpacing = () => {
    const x0 = logicalX(chart, 0) ?? 0;
    const x1 = logicalX(chart, 1) ?? x0 + 1;
    return x1 - x0 || 1;
  };
  const plotWidth = () => {
    const width = chart.timeScale().width();
    return width > 8 ? width : container.clientWidth;
  };

  const layout = () => {
    if (!geom || geom.hidden || !geom.baseT0 || !geom.baseT1) {
      layer.style.display = "none";
      return;
    }
    const box = resolvedImage(geom);
    const x1 = logicalX(chart, box.i0);
    const x2 = logicalX(chart, box.i1);
    if (x1 == null || x2 == null) {
      layer.style.display = "none";
      return;
    }
    const heightPx = Math.max(1, container.clientHeight);
    const plotW = plotWidth();
    let left = Math.min(x1, x2);
    let width = Math.max(8, Math.abs(x2 - x1));
    let top = box.top * heightPx;
    let height = Math.max(8, box.height * heightPx);
    const rawLeft = left;
    const rawWidth = width;
    const rawTop = top;
    const rawHeight = height;
    if (width > plotW) {
      width = plotW;
      left = 0;
    }
    if (left < 0) left = 0;
    if (left + width > plotW) left = Math.max(0, plotW - width);
    if (height > heightPx) {
      height = heightPx;
      top = 0;
    }
    if (top < 0) top = 0;
    if (top + height > heightPx) top = Math.max(0, heightPx - height);
    const rangeReady = chart.timeScale().getVisibleLogicalRange();
    if (!drag && rangeReady && plotW > 20 && (Math.abs(left - rawLeft) > 0.5 || Math.abs(width - rawWidth) > 0.5 || Math.abs(top - rawTop) > 0.5 || Math.abs(height - rawHeight) > 0.5)) {
      const spacing = barSpacing();
      const i0 = box.i0 + (left - rawLeft) / spacing;
      const i1 = i0 + width / spacing;
      writeResolved(geom, i0, i1, top / heightPx, height / heightPx);
    }
    layer.style.display = "block";
    img.style.opacity = String(Math.max(0.05, Math.min(1, geom.opacity)));
    for (const el of [img, frame]) {
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      el.style.width = `${width}px`;
      el.style.height = `${height}px`;
    }
    frame.hidden = !geom.move;
  };

  const showUrl = (url: string) => {
    if (shownUrl === url && img.isConnected) return;
    shownUrl = url;
    const next = document.createElement("img");
    next.className = "local-overlay-img";
    next.alt = "";
    next.draggable = false;
    next.dataset.kind = "move";
    next.addEventListener("mousedown", onOverlayDown);
    next.addEventListener("load", () => layout());
    next.src = url;
    img.replaceWith(next);
    img = next;
  };

  type ImageDrag = {
    kind: HandleKind;
    x: number;
    y: number;
    i0: number;
    i1: number;
    top: number;
    height: number;
    left: number;
    width: number;
    spacing: number;
  };
  let drag: ImageDrag | null = null;

  const publishImage = () => {
    if (geom) options.onLocalImage?.(geom);
  };

  function onOverlayDown(ev: MouseEvent) {
    if (ev.button !== 0 || !geom) return;
    const kind = ((ev.currentTarget as HTMLElement).dataset.kind || "move") as HandleKind;
    ev.preventDefault();
    ev.stopPropagation();
    geom.move = true;
    const box = resolvedImage(geom);
    const heightPx = Math.max(1, container.clientHeight);
    const x1 = logicalX(chart, box.i0) ?? 0;
    const x2 = logicalX(chart, box.i1) ?? x1 + 8;
    drag = {
      kind,
      x: ev.clientX,
      y: ev.clientY,
      i0: box.i0,
      i1: box.i1,
      top: box.top * heightPx,
      height: box.height * heightPx,
      left: Math.min(x1, x2),
      width: Math.max(8, Math.abs(x2 - x1)),
      spacing: barSpacing(),
    };
    window.addEventListener("mousemove", onDragMove);
    window.addEventListener("mouseup", onDragUp);
    publishImage();
    layout();
  }

  const onDragMove = (ev: MouseEvent) => {
    if (!drag || !geom) return;
    ev.preventDefault();
    const dx = ev.clientX - drag.x;
    const dy = ev.clientY - drag.y;
    const chartH = Math.max(1, container.clientHeight);
    const plotW = plotWidth();
    const minPx = 28;
    let i0 = drag.i0;
    let i1 = drag.i1;
    let top = drag.top;
    let height = drag.height;
    const bottom0 = drag.top + drag.height;
    const spacing = drag.spacing;
    const shiftIndex = (px: number) => px / spacing;
    if (drag.kind === "move") {
      let left = drag.left + dx;
      if (left < 0) left = 0;
      if (left + drag.width > plotW) left = Math.max(0, plotW - drag.width);
      const di = shiftIndex(left - drag.left);
      i0 = drag.i0 + di;
      i1 = drag.i1 + di;
      top = drag.top + dy;
      if (top < 0) top = 0;
      if (top + height > chartH) top = Math.max(0, chartH - height);
    } else {
      if (drag.kind.includes("e")) {
        let right = drag.left + drag.width + dx;
        if (right > plotW) right = plotW;
        if (right < drag.left + minPx) right = drag.left + minPx;
        i1 = drag.i0 + shiftIndex(right - drag.left);
        i0 = drag.i0;
      } else if (drag.kind.includes("w")) {
        let left = drag.left + dx;
        if (left < 0) left = 0;
        if (left > drag.left + drag.width - minPx) left = drag.left + drag.width - minPx;
        i0 = drag.i0 + shiftIndex(left - drag.left);
        i1 = drag.i1;
      }
      if (drag.kind.includes("n")) {
        top = drag.top + dy;
        if (top < 0) top = 0;
        if (top > bottom0 - minPx) top = Math.max(0, bottom0 - minPx);
        height = bottom0 - top;
      } else if (drag.kind.includes("s")) {
        let bottom = bottom0 + dy;
        if (bottom > chartH) bottom = chartH;
        if (bottom < drag.top + minPx) bottom = drag.top + minPx;
        top = drag.top;
        height = bottom - top;
      }
    }
    writeResolved(geom, i0, i1, top / chartH, height / chartH);
    publishImage();
    layout();
  };

  const onDragUp = () => {
    drag = null;
    window.removeEventListener("mousemove", onDragMove);
    window.removeEventListener("mouseup", onDragUp);
    if (geom) {
      geom.userPlaced = true;
      rememberPlacement();
      publishImage();
    }
  };

  for (const handle of frame.querySelectorAll<HTMLElement>(".local-overlay-handle")) {
    handle.addEventListener("mousedown", onOverlayDown);
  }
  const onChartMouseDown = (ev: MouseEvent) => {
    if (!geom?.move || drag) return;
    if (layer.contains(ev.target as Node)) return;
    geom.move = false;
    publishImage();
    layout();
  };
  container.addEventListener("mousedown", onChartMouseDown, true);

  const onRange = () => layout();
  chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);
  const resizeObserver = new ResizeObserver(() => layout());
  resizeObserver.observe(container);

  const applyImage = (next: ImageGeom | null) => {
    if (!next) {
      geom = null;
      shownUrl = "";
      img.removeAttribute("src");
      layer.style.display = "none";
      frame.hidden = true;
      return;
    }
    const needsPlace = !next.baseT0 || !next.baseT1 || !next.baseHeight;
    if (needsPlace) {
      if (next.userPlaced && next.placedT0 && next.placedT1) restorePlaced(next);
      else seedImage(next);
    }
    geom = next;
    showUrl(next.url);
    layout();
    if (!needsPlace && next.userPlaced) rememberPlacement();
  };
  if (options.localImage?.baseT0 && options.localImage.baseT1 && options.localImage.baseHeight) applyImage(options.localImage);


  let cursorListener: (readout: Readout | null) => void = () => {};
  let cursorIndex = series.length - 1;
  let suppressCrosshair = false;

  const emit = (index: number) => {
    cursorIndex = Math.max(0, Math.min(series.length - 1, index));
    const bar = series[cursorIndex];
    if (!bar) return;
    suppressCrosshair = true;
    chart.setCrosshairPosition(bar.close, bar.date as Time, price);
    cursorListener(makeReadout(bundle, interval, cursorIndex, options.threshold, options.useScale));
    window.setTimeout(() => {
      suppressCrosshair = false;
    }, 80);
  };

  chart.subscribeCrosshairMove((param: MouseEventParams<Time>) => {
    if (suppressCrosshair || !param.time) return;
    const iso = typeof param.time === "string" ? param.time : businessDay(param.time);
    const index = series.findIndex((bar) => bar.date === iso);
    if (index >= 0) {
      cursorIndex = index;
      cursorListener(makeReadout(bundle, interval, index, options.threshold, options.useScale));
    }
  });

  const handles: ChartHandles = {
    setCursorListener(fn) {
      cursorListener = fn;
      emit(cursorIndex);
    },
    step(delta) {
      const next = Math.max(0, Math.min(series.length - 1, cursorIndex + delta));
      const range = chart.timeScale().getVisibleLogicalRange();
      if (range && (next < range.from + 1 || next > range.to - 2)) {
        const span = range.to - range.from;
        chart.timeScale().setVisibleLogicalRange({ from: next - span * 0.35, to: next + span * 0.65 });
      }
      emit(next);
    },
    zoom(factor) {
      const range = chart.timeScale().getVisibleLogicalRange();
      if (!range) return;
      const span = (range.to - range.from) * factor;
      const mid = (range.from + range.to) / 2;
      chart.timeScale().setVisibleLogicalRange({ from: mid - span / 2, to: mid + span / 2 });
    },
    pan(bars) {
      const range = chart.timeScale().getVisibleLogicalRange();
      if (!range) return;
      chart.timeScale().setVisibleLogicalRange({ from: range.from + bars, to: range.to + bars });
    },
    setRange(from, to) {
      const start = series.find((bar) => bar.date >= from)?.date ?? series[0]?.date;
      const end = [...series].reverse().find((bar) => bar.date <= to)?.date ?? series[series.length - 1]?.date;
      if (start && end) chart.timeScale().setVisibleRange({ from: start as Time, to: end as Time });
    },
    setOpacity(compareOpacity, annotationOpacity) {
      overlay.opacity = annotationOpacity;
      compare?.applyOptions({ color: rgba("#0f766e", compareOpacity) });
      chart.applyOptions({});
    },
    setThreshold(pct) {
      options.threshold = pct;
      emit(cursorIndex);
    },
    setUseScale(on) {
      options.useScale = on;
      emit(cursorIndex);
    },
    setShowRs(on) {
      rs.applyOptions({ visible: on });
      markerApi.setMarkers(on ? markers : []);
    },
    setShowCompare(on) {
      compare?.applyOptions({ visible: on });
    },
    setLocalImage(next) {
      applyImage(next);
    },
    localImage() {
      return geom;
    },
    destroy() {
      window.removeEventListener("mousemove", onDragMove);
      window.removeEventListener("mouseup", onDragUp);
      container.removeEventListener("mousedown", onChartMouseDown, true);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
      resizeObserver.disconnect();
      layer.remove();
      chart.remove();
    },
  };
  return handles;
}

function rgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function businessDay(time: Time): string {
  if (typeof time === "string") return time;
  if (typeof time === "number") return new Date(time * 1000).toISOString().slice(0, 10);
  const day = time as { year: number; month: number; day: number };
  return `${day.year}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`;
}
