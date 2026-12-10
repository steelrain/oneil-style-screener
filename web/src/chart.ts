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
  baseTop: number;
  baseBot: number;
  scaleX: number;
  scaleY: number;
  panMs: number;
  panPrice: number;
};

type ImageBox = { t0: string; t1: string; top: number; bot: number };
type HitBox = { l: number; t: number; r: number; b: number };

function resolvedImage(geom: ImageGeom): ImageBox {
  const a = Date.parse(`${geom.baseT0}T00:00:00Z`);
  const b = Date.parse(`${geom.baseT1}T00:00:00Z`);
  const mid = (a + b) / 2 + geom.panMs;
  const half = (Math.abs(b - a) / 2) * geom.scaleX;
  const midP = (geom.baseTop + geom.baseBot) / 2 + geom.panPrice;
  const halfP = (Math.abs(geom.baseTop - geom.baseBot) / 2) * geom.scaleY;
  return {
    t0: new Date(mid - half).toISOString().slice(0, 10),
    t1: new Date(mid + half).toISOString().slice(0, 10),
    top: midP + halfP,
    bot: midP - halfP,
  };
}

type HandleKind = "move" | "n" | "s" | "e" | "w" | "nw" | "ne" | "se" | "sw";

function writeResolved(geom: ImageGeom, t0: number, t1: number, top: number, bot: number): void {
  const a = Date.parse(`${geom.baseT0}T00:00:00Z`);
  const b = Date.parse(`${geom.baseT1}T00:00:00Z`);
  const baseHalf = Math.max(1, Math.abs(b - a) / 2);
  geom.panMs = (t0 + t1) / 2 - (a + b) / 2;
  geom.scaleX = Math.min(8, Math.max(0.08, Math.abs(t1 - t0) / 2 / baseHalf));
  const baseHalfP = Math.max(1e-6, Math.abs(geom.baseTop - geom.baseBot) / 2);
  geom.panPrice = (top + bot) / 2 - (geom.baseTop + geom.baseBot) / 2;
  geom.scaleY = Math.min(8, Math.max(0.08, Math.abs(top - bot) / 2 / baseHalfP));
}

function hitKind(hit: HitBox, x: number, y: number, selected: boolean): HandleKind | null {
  if (selected) {
    const mx = (hit.l + hit.r) / 2;
    const my = (hit.t + hit.b) / 2;
    const spots: [HandleKind, number, number][] = [
      ["nw", hit.l, hit.t],
      ["ne", hit.r, hit.t],
      ["se", hit.r, hit.b],
      ["sw", hit.l, hit.b],
      ["n", mx, hit.t],
      ["e", hit.r, my],
      ["s", mx, hit.b],
      ["w", hit.l, my],
    ];
    for (const [kind, hx, hy] of spots) {
      if (Math.abs(x - hx) <= 16 && Math.abs(y - hy) <= 16) return kind;
    }
  }
  if (x >= hit.l && x <= hit.r && y >= hit.t && y <= hit.b) return "move";
  return null;
}

function cursorFor(kind: HandleKind | null): string {
  if (kind === "move") return "move";
  if (kind === "n" || kind === "s") return "ns-resize";
  if (kind === "e" || kind === "w") return "ew-resize";
  if (kind === "nw" || kind === "se") return "nwse-resize";
  if (kind === "ne" || kind === "sw") return "nesw-resize";
  return "";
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

function xForDate(iso: string, dates: string[], chart: IChartApi): number | null {
  if (!dates.length) return null;
  if (iso <= dates[0]) return logicalX(chart, 0);
  const last = dates.length - 1;
  if (iso >= dates[last]) return logicalX(chart, last);
  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid] <= iso) lo = mid;
    else hi = mid;
  }
  const span = Date.parse(`${dates[hi]}T00:00:00Z`) - Date.parse(`${dates[lo]}T00:00:00Z`) || 1;
  const frac = (Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${dates[lo]}T00:00:00Z`)) / span;
  return logicalX(chart, lo + frac);
}

class LocalImageRenderer implements IPrimitivePaneRenderer {
  constructor(
    private img: HTMLImageElement,
    private hit: HitBox | null,
    private opacity: number,
    private outline: boolean,
  ) {}

  draw(target: { useBitmapCoordinateSpace: (fn: (scope: { context: CanvasRenderingContext2D; horizontalPixelRatio: number; verticalPixelRatio: number }) => void) => void }): void {
    const box = this.hit;
    if (!box || !this.img.complete || this.img.naturalWidth === 0) return;
    target.useBitmapCoordinateSpace((scope) => {
      const ctx = scope.context;
      const hr = scope.horizontalPixelRatio;
      const vr = scope.verticalPixelRatio;
      const x = Math.round(box.l * hr);
      const y = Math.round(box.t * vr);
      const w = Math.round((box.r - box.l) * hr);
      const h = Math.round((box.b - box.t) * vr);
      if (w < 2 || h < 2) return;
      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, this.opacity));
      ctx.drawImage(this.img, x, y, w, h);
      ctx.restore();
      if (this.outline) {
        ctx.save();
        ctx.strokeStyle = "rgba(28, 27, 25, 0.9)";
        ctx.lineWidth = Math.max(1, hr);
        ctx.strokeRect(x + 0.5 * hr, y + 0.5 * vr, Math.max(1, w - hr), Math.max(1, h - vr));
        const mx = (box.l + box.r) / 2;
        const my = (box.t + box.b) / 2;
        const spots = [
          [box.l, box.t],
          [mx, box.t],
          [box.r, box.t],
          [box.r, my],
          [box.r, box.b],
          [mx, box.b],
          [box.l, box.b],
          [box.l, my],
        ];
        const s = 10 * Math.max(hr, vr);
        for (const [cx, cy] of spots) {
          const hx = Math.round(cx * hr - s / 2);
          const hy = Math.round(cy * vr - s / 2);
          ctx.fillStyle = "#fffdf8";
          ctx.fillRect(hx, hy, s, s);
          ctx.strokeRect(hx, hy, s, s);
        }
        ctx.restore();
      }
    });
  }
}

class LocalImageView implements IPrimitivePaneView {
  private drawn = new LocalImageRenderer(new Image(), null, 0.5, false);
  constructor(private owner: LocalImagePrimitive) {}
  sync(): void {
    const geom = this.owner.geom;
    const chart = this.owner.chart;
    const series = this.owner.series;
    if (!geom || geom.hidden || !geom.baseT0 || !geom.baseT1 || !chart || !series) {
      this.owner.hit = null;
      this.drawn = new LocalImageRenderer(this.owner.img, null, geom?.opacity ?? 0, false);
      return;
    }
    const box = resolvedImage(geom);
    const x1 = xForDate(box.t0, this.owner.dates, chart);
    const x2 = xForDate(box.t1, this.owner.dates, chart);
    const y1 = series.priceToCoordinate(box.top);
    const y2 = series.priceToCoordinate(box.bot);
    if (x1 == null || x2 == null || y1 == null || y2 == null) {
      this.owner.hit = null;
      this.drawn = new LocalImageRenderer(this.owner.img, null, geom.opacity, geom.move);
      return;
    }
    const hit = { l: Math.min(x1, x2), r: Math.max(x1, x2), t: Math.min(y1, y2), b: Math.max(y1, y2) };
    this.owner.hit = hit;
    this.drawn = new LocalImageRenderer(this.owner.img, hit, geom.opacity, geom.move);
  }
  renderer(): IPrimitivePaneRenderer {
    return this.drawn;
  }
  zOrder(): "top" {
    return "top";
  }
}

class LocalImagePrimitive implements ISeriesPrimitive<Time> {
  chart: IChartApi | null = null;
  series: ISeriesApi<"Candlestick", Time> | null = null;
  geom: ImageGeom | null = null;
  dates: string[] = [];
  hit: HitBox | null = null;
  img = new Image();
  private requestUpdate: () => void = () => {};
  private view = new LocalImageView(this);
  private loadedUrl = "";

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series as ISeriesApi<"Candlestick", Time>;
    this.requestUpdate = () => param.requestUpdate();
  }
  detached(): void {
    this.chart = null;
    this.series = null;
  }
  setGeom(geom: ImageGeom | null): void {
    this.geom = geom;
    if (geom && geom.url !== this.loadedUrl) {
      this.loadedUrl = geom.url;
      this.img = new Image();
      this.img.onload = () => this.requestUpdate();
      this.img.src = geom.url;
    }
    this.requestUpdate();
  }
  updateAllViews(): void {
    this.view.sync();
  }
  paneViews(): readonly IPrimitivePaneView[] {
    return this.geom && !this.geom.hidden ? [this.view] : [];
  }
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
  const rsPane = chart.addPane();
  const volumePane = chart.addPane();
  chart.panes()[0].setStretchFactor(3.2);
  rsPane.setStretchFactor(0.85);
  volumePane.setStretchFactor(1);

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
  const localImage = new LocalImagePrimitive();
  localImage.dates = series.map((bar) => bar.date);
  overlay.daily = bundle.daily;
  overlay.bars = series;
  price.attachPrimitive(overlay);
  price.attachPrimitive(localImage);

  const seedImage = (geom: ImageGeom): ImageGeom => {
    const range = chart.timeScale().getVisibleLogicalRange();
    const from = range ? Math.max(0, Math.floor(range.from)) : Math.max(0, series.length - 80);
    const to = range ? Math.min(series.length - 1, Math.ceil(range.to)) : series.length - 1;
    const left = Math.min(from, series.length - 1);
    const right = Math.max(0, Math.min(to, series.length - 1));
    geom.baseT0 = series[Math.min(left, right)].date;
    geom.baseT1 = series[Math.max(left, right)].date;
    const paneHeight = chart.panes()[0]?.getHeight() || 0;
    const topPrice = paneHeight > 16 ? price.coordinateToPrice(8) : null;
    const botPrice = paneHeight > 16 ? price.coordinateToPrice(paneHeight - 8) : null;
    if (topPrice != null && botPrice != null && topPrice !== botPrice) {
      geom.baseTop = topPrice;
      geom.baseBot = botPrice;
    } else {
      const slice = series.slice(Math.min(left, right), Math.max(left, right) + 1);
      const use = slice.length ? slice : series;
      geom.baseTop = Math.max(...use.map((bar) => bar.high));
      geom.baseBot = Math.min(...use.map((bar) => bar.low));
    }
    if (!geom.scaleX) geom.scaleX = 0.72;
    if (!geom.scaleY) geom.scaleY = 0.72;
    return geom;
  };
  if (options.localImage?.baseT0 && options.localImage.baseT1) localImage.setGeom(options.localImage);

  type ImageDrag = {
    kind: HandleKind;
    x: number;
    y: number;
    t0: number;
    t1: number;
    top: number;
    bot: number;
    msPerPx: number;
    pricePerPx: number;
  };
  let drag: ImageDrag | null = null;

  const pointInChart = (ev: MouseEvent) => {
    const rect = container.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  };
  const kindAt = (ev: MouseEvent): HandleKind | null => {
    const geom = localImage.geom;
    const hit = localImage.hit;
    if (!geom || geom.hidden || !hit) return null;
    const p = pointInChart(ev);
    return hitKind(hit, p.x, p.y, geom.move);
  };
  const lockChart = (locked: boolean) => {
    chart.applyOptions({
      handleScroll: { mouseWheel: true, pressedMouseMove: !locked, horzTouchDrag: !locked, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: !locked, axisPressedMouseMove: !locked },
    });
  };
  const publishImage = () => {
    if (localImage.geom) options.onLocalImage?.(localImage.geom);
  };
  const applyDrag = (ev: MouseEvent) => {
    if (!drag || !localImage.geom) return;
    const dx = ev.clientX - drag.x;
    const dy = ev.clientY - drag.y;
    const dMs = dx * drag.msPerPx;
    const dPrice = dy * drag.pricePerPx;
    let t0 = drag.t0;
    let t1 = drag.t1;
    let top = drag.top;
    let bot = drag.bot;
    const minMs = Math.max(1, Math.abs(drag.msPerPx) * 28);
    const minPrice = Math.max(1e-6, Math.abs(drag.pricePerPx) * 28);
    if (drag.kind === "move") {
      t0 += dMs;
      t1 += dMs;
      top -= dPrice;
      bot -= dPrice;
    } else {
      if (drag.kind.includes("e")) t1 = drag.t1 + dMs;
      if (drag.kind.includes("w")) t0 = drag.t0 + dMs;
      if (drag.kind.includes("n")) top = drag.top - dPrice;
      if (drag.kind.includes("s")) bot = drag.bot - dPrice;
      if (t1 < t0 + minMs) {
        if (drag.kind.includes("w")) t0 = t1 - minMs;
        else t1 = t0 + minMs;
      }
      if (top < bot + minPrice) {
        if (drag.kind.includes("s")) bot = top - minPrice;
        else top = bot + minPrice;
      }
    }
    writeResolved(localImage.geom, t0, t1, top, bot);
    localImage.setGeom(localImage.geom);
    publishImage();
  };
  const onMouseDown = (ev: MouseEvent) => {
    if (ev.button !== 0) return;
    const geom = localImage.geom;
    const hit = localImage.hit;
    const kind = kindAt(ev);
    if (!geom || !hit || !kind) {
      if (geom?.move) {
        geom.move = false;
        localImage.setGeom(geom);
        publishImage();
        container.style.cursor = "";
      }
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    if (!geom.move) {
      geom.move = true;
      localImage.setGeom(geom);
    }
    const box = resolvedImage(geom);
    drag = {
      kind,
      x: ev.clientX,
      y: ev.clientY,
      t0: Date.parse(`${box.t0}T00:00:00Z`),
      t1: Date.parse(`${box.t1}T00:00:00Z`),
      top: box.top,
      bot: box.bot,
      msPerPx: (Date.parse(`${box.t1}T00:00:00Z`) - Date.parse(`${box.t0}T00:00:00Z`)) / Math.max(8, hit.r - hit.l),
      pricePerPx: (box.top - box.bot) / Math.max(8, hit.b - hit.t),
    };
    lockChart(true);
    container.style.cursor = cursorFor(kind);
    publishImage();
  };
  const onMouseMove = (ev: MouseEvent) => {
    if (drag) {
      ev.preventDefault();
      ev.stopPropagation();
      applyDrag(ev);
      return;
    }
    container.style.cursor = cursorFor(kindAt(ev));
  };
  const onMouseUp = (ev: MouseEvent) => {
    if (!drag) return;
    ev.preventDefault();
    ev.stopPropagation();
    applyDrag(ev);
    drag = null;
    lockChart(false);
    container.style.cursor = cursorFor(kindAt(ev));
  };
  container.addEventListener("mousedown", onMouseDown, true);
  window.addEventListener("mousemove", onMouseMove, true);
  window.addEventListener("mouseup", onMouseUp, true);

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
    setLocalImage(geom) {
      if (!geom) {
        localImage.setGeom(null);
        return;
      }
      if (!geom.baseT0 || !geom.baseT1) seedImage(geom);
      localImage.setGeom(geom);
    },
    localImage() {
      return localImage.geom;
    },
    destroy() {
      container.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mousemove", onMouseMove, true);
      window.removeEventListener("mouseup", onMouseUp, true);
      container.style.cursor = "";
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
