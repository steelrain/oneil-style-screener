import { mountChart, type ChartHandles, type ImageGeom, type MoveBox } from "./chart";
import { buildBundle, checkUserAnnotation, columnsToBars, nearestIndex } from "./indicators";
import type {
  CatalogFile,
  CatalogItem,
  IndexFile,
  Lang,
  PriceFile,
  UserAnnotation,
  UserLeader,
  ValidationFile,
  ValidationItem,
} from "./types";

const USER_KEY = "ml.userLeaders.v1";
const PRICE_KEY = "ml.userPrices.v1";
const BASE = import.meta.env.BASE_URL;
const staticHost = import.meta.env.PROD;

function dataUrl(path: string): string {
  return `${BASE}${path.replace(/^\//, "")}`;
}

type View = "chart" | "stats" | "add";
type CoverageFilter = "all" | "covers_move" | "covers_move_unverified" | "after_move_only" | "none";

const state: {
  catalog: CatalogFile | null;
  validation: ValidationFile | null;
  index: IndexFile | null;
  prices: Map<string, PriceFile>;
  users: UserLeader[];
  userPrices: Map<string, PriceFile>;
  view: View;
  lang: Lang;
  selected: number | string | null;
  coverage: CoverageFilter;
  tier: string;
  era: string;
  q: string;
  sort: string;
  interval: "W" | "D";
  style: "hlc" | "candle";
  preset: string;
  compareOpacity: number;
  annotationOpacity: number;
  threshold: number;
  useScale: boolean;
  showRs: boolean;
  showCompare: boolean;
  chart: ChartHandles | null;
  customFrom: string;
  customTo: string;
  chartHeight: number | null;
  localImage: ImageGeom | null;
} = {
  catalog: null,
  validation: null,
  index: null,
  prices: new Map(),
  users: loadUsers(),
  userPrices: loadUserPrices(),
  view: "chart",
  lang: (localStorage.getItem("ml.lang") as Lang) || "ko",
  selected: null,
  coverage: "all",
  tier: "all",
  era: "all",
  q: "",
  sort: "coverage",
  interval: "W",
  style: "hlc",
  preset: "move",
  compareOpacity: 0.45,
  annotationOpacity: 1,
  threshold: 3,
  useScale: true,
  showRs: true,
  showCompare: true,
  chart: null,
  customFrom: "",
  customTo: "",
  chartHeight: null,
  localImage: null,
};

const sidebar = document.querySelector<HTMLElement>("#sidebar")!;
const stage = document.querySelector<HTMLElement>("#stage")!;
const langBtn = document.querySelector<HTMLButtonElement>("#lang")!;

document.querySelectorAll<HTMLButtonElement>(".views button").forEach((button) => {
  button.addEventListener("click", () => {
    state.view = button.dataset.view as View;
    document.querySelectorAll(".views button").forEach((item) => item.classList.toggle("on", item === button));
    renderStage();
  });
});
langBtn.addEventListener("click", () => {
  state.lang = state.lang === "ko" ? "en" : "ko";
  localStorage.setItem("ml.lang", state.lang);
  langBtn.textContent = state.lang === "ko" ? "노트 EN" : "노트 KO";
  render();
});
langBtn.textContent = state.lang === "ko" ? "노트 EN" : "노트 KO";

window.addEventListener("keydown", (event) => {
  const target = event.target as HTMLElement | null;
  if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
  if (!state.chart) return;
  if (event.key === "ArrowLeft") {
    state.chart.step(event.shiftKey ? -4 : -1);
    event.preventDefault();
  } else if (event.key === "ArrowRight") {
    state.chart.step(event.shiftKey ? 4 : 1);
    event.preventDefault();
  }
});

async function boot(): Promise<void> {
  sidebar.innerHTML = `<p class="empty">카탈로그를 읽는 중…</p>`;
  const [catalog, validation, index] = await Promise.all([
    fetch(dataUrl("data/leaders.json")).then((res) => res.json() as Promise<CatalogFile>),
    fetch(dataUrl("data/validation.json")).then((res) => (res.ok ? (res.json() as Promise<ValidationFile>) : null)),
    fetch(dataUrl("data/index_gspc.json")).then((res) => (res.ok ? (res.json() as Promise<IndexFile>) : null)),
  ]);
  state.catalog = catalog;
  state.validation = validation;
  state.index = index;
  const first = filtered()[0];
  if (!first) {
    render();
    return;
  }
  await select("origin" in first ? first.id : first.no);
}

function validationByNo(no: number): ValidationItem | undefined {
  return state.validation?.items.find((item) => item.no === no);
}

function filtered(): (CatalogItem | UserLeader)[] {
  const items = state.catalog?.items ?? [];
  const q = state.q.trim().toLowerCase();
  let rows: (CatalogItem | UserLeader)[] = items.filter((item) => {
    if (state.coverage !== "all" && item.data_coverage !== state.coverage) return false;
    if (state.tier === "user") return false;
    if (state.tier !== "all" && item.tier !== state.tier) return false;
    if (state.era !== "all" && item.era !== state.era) return false;
    if (!q) return true;
    return [item.company, item.ticker_yahoo, item.ticker_hist, item.sector.en, item.sector.ko, String(item.no)]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
  if (state.tier === "all" || state.tier === "user") {
    const users = state.users.filter((user) => {
      if (state.coverage !== "all") return false;
      if (!q) return true;
      return `${user.ticker} ${user.company}`.toLowerCase().includes(q);
    });
    if (state.tier === "user") rows = users;
    else if (state.tier === "all") rows = [...rows, ...users];
  }
  const rank: Record<string, number> = { covers_move: 0, covers_move_unverified: 1, series_only: 2, after_move_only: 3, none: 4 };
  rows.sort((a, b) => {
    if (state.sort === "gain") return num(b, "gain") - num(a, "gain");
    if (state.sort === "weeks") return num(b, "weeks") - num(a, "weeks");
    if (state.sort === "year") return num(a, "year") - num(b, "year");
    if (state.sort === "name") return nameOf(a).localeCompare(nameOf(b));
    const ar = "origin" in a ? 4 : rank[a.data_coverage] ?? 5;
    const br = "origin" in b ? 4 : rank[b.data_coverage] ?? 5;
    if (ar !== br) return ar - br;
    return num(a, "year") - num(b, "year") || num(a, "no") - num(b, "no");
  });
  return rows;
}

function num(item: CatalogItem | UserLeader, key: "gain" | "weeks" | "year" | "no"): number {
  if ("origin" in item) return key === "no" ? 1000 : 0;
  if (key === "gain") return item.gain_pct || 0;
  if (key === "weeks") return item.duration_weeks || 0;
  if (key === "year") {
    if (item.tier === "book_chart_extra" && !item.move_start_ym) return 10000;
    const fromMonth = item.move_start_ym ? Number(item.move_start_ym.slice(0, 4)) : 0;
    return item.move_start_year_source || fromMonth || 0;
  }
  return item.no;
}
function nameOf(item: CatalogItem | UserLeader): string {
  return "origin" in item ? item.company : item.company;
}

function render(): void {
  renderSidebar();
  renderStage();
}

function listMarkup(): string {
  const rows = filtered();
  let lastGroup = "";
  const list = rows
    .map((item) => {
      const group = "origin" in item ? "내 종목" : coverageLabel(item.data_coverage);
      const head = state.sort === "coverage" && group !== lastGroup ? `<div class="group">${esc(group)}</div>` : "";
      lastGroup = group;
      return head + rowButton(item);
    })
    .join("");
  return list || `<p class="empty">조건에 맞는 종목이 없습니다.</p>`;
}

function renderList(): void {
  const rows = sidebar.querySelector("#rows");
  if (!rows) return;
  rows.innerHTML = listMarkup();
}

function renderSidebar(): void {
  const items = state.catalog?.items ?? [];
  const counts = {
    covers_move: items.filter((item) => item.data_coverage === "covers_move").length,
    unverified: items.filter((item) => item.data_coverage === "covers_move_unverified").length,
    after: items.filter((item) => item.data_coverage === "after_move_only").length,
    none: items.filter((item) => item.data_coverage === "none").length,
    series: items.filter((item) => item.data_coverage === "series_only").length,
    supplement: items.filter((item) => item.tier === "supplement_post2008").length,
    extra: items.filter((item) => item.tier === "book_chart_extra").length,
    extraNone: items.filter((item) => item.tier === "book_chart_extra" && item.data_coverage === "none").length,
  };
  const eras = [...new Set(items.map((item) => item.era).filter(Boolean))];
  sidebar.innerHTML = `
    <div class="filters">
      <input id="q" placeholder="회사, 티커, 번호" value="${esc(state.q)}" />
      <div class="chips" id="cov">
        ${chip("all", "전체")}
        ${chip("covers_move", "구간 가능")}
        ${chip("covers_move_unverified", "미확인")}
        ${chip("after_move_only", "이후만")}
        ${chip("series_only", "시세만")}
        ${chip("none", "데이터 없음")}
      </div>
      <div class="chips" id="tier">
        ${tierChip("all", "모든 구분")}
        ${tierChip("core_book_list", "핵심 목록")}
        ${tierChip("supplement_post2008", "목록 외")}
        ${tierChip("book_chart_extra", "책 차트")}
        ${tierChip("user", "내 종목")}
      </div>
      <select id="era">
        <option value="all">모든 시대</option>
        ${eras.map((era) => `<option value="${esc(era)}" ${era === state.era ? "selected" : ""}>${esc(era)}</option>`).join("")}
      </select>
      <select id="sort">
        ${opt("coverage", "데이터 상태순")}
        ${opt("year", "연도순")}
        ${opt("gain", "상승률순")}
        ${opt("weeks", "기간순")}
        ${opt("name", "이름순")}
      </select>
      <p class="summary">핵심 목록 100 · 구간 차트 ${counts.covers_move - counts.supplement} · 미확인 ${counts.unverified} · 이후만 ${counts.after} · 없음 ${counts.none - counts.extraNone}. 보충 ${counts.supplement}개는 목록 밖이며 수치는 Yahoo 주봉 계산입니다. 책 차트 ${counts.extra}개는 이름만 추가했습니다. 시세 ${counts.series}, 티커 없음 ${counts.extraNone}.</p>
    </div>
    <div id="rows">${listMarkup()}</div>
  `;
  sidebar.querySelector<HTMLInputElement>("#q")!.addEventListener("input", (event) => {
    state.q = (event.target as HTMLInputElement).value;
    renderList();
  });
  sidebar.querySelector("#cov")!.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest("button");
    if (!button) return;
    state.coverage = button.dataset.cov as CoverageFilter;
    renderSidebar();
  });
  sidebar.querySelector("#tier")!.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest("button");
    if (!button) return;
    state.tier = button.dataset.tier || "all";
    renderSidebar();
  });
  sidebar.querySelector<HTMLSelectElement>("#era")!.addEventListener("change", (event) => {
    state.era = (event.target as HTMLSelectElement).value;
    renderSidebar();
  });
  sidebar.querySelector<HTMLSelectElement>("#sort")!.addEventListener("change", (event) => {
    state.sort = (event.target as HTMLSelectElement).value;
    renderSidebar();
  });
  sidebar.querySelector("#rows")!.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>(".row");
    if (!button) return;
    const id = button.dataset.id || "";
    void select(id.startsWith("u:") ? id.slice(2) : Number(id));
  });
}

function chip(id: string, label: string): string {
  return `<button type="button" data-cov="${id}" class="${state.coverage === id ? "on" : ""}">${label}</button>`;
}
function tierChip(id: string, label: string): string {
  return `<button type="button" data-tier="${id}" class="${state.tier === id ? "on" : ""}">${label}</button>`;
}
function opt(id: string, label: string): string {
  return `<option value="${id}" ${state.sort === id ? "selected" : ""}>${label}</option>`;
}

function rowButton(item: CatalogItem | UserLeader): string {
  if ("origin" in item) {
    const on = state.selected === item.id ? "on" : "";
    return `<button class="row ${on}" data-id="u:${esc(item.id)}"><b class="num">+</b><span>${esc(item.ticker)} <small>${esc(item.company)}</small></span><span class="badge">로컬</span></button>`;
  }
  const validation = validationByNo(item.no);
  const on = state.selected === item.no ? "on" : "";
  const badge = validation?.badge || item.data_coverage;
  const supplement =
    item.tier === "supplement_post2008"
      ? `<span class="badge supplement">목록 외</span>`
      : item.tier === "book_chart_extra"
        ? `<span class="badge supplement">책 차트</span>`
        : "";
  const gain = item.gain_pct ? `${Math.round(item.gain_pct).toLocaleString("en-US")}%` : "";
  const sub = item.tier === "book_chart_extra" ? esc(item.era_ko) : `${esc(item.era_ko)} · ${item.move_start_year_source}`;
  return `<button class="row ${on}" data-id="${item.no}"><b class="num">${item.no}</b><span>${esc(item.ticker_yahoo || item.ticker_hist || "—")} ${esc(item.company)}<small>${sub}</small></span><span>${supplement}<span class="badge ${esc(badge)}">${esc(badgeLabel(badge))}</span><small class="num">${gain}</small></span></button>`;
}

async function select(id: number | string): Promise<void> {
  state.selected = id;
  state.view = "chart";
    document.querySelectorAll<HTMLButtonElement>(".views button").forEach((button) => button.classList.toggle("on", button.dataset.view === "chart"));
  renderSidebar();
  renderStage();
}

async function loadPrice(ticker: string, user: UserLeader | null): Promise<PriceFile> {
  if (user) {
    const cached = state.userPrices.get(ticker);
    if (cached) return cached;
  }
  const cached = state.prices.get(ticker);
  if (cached) return cached;
  const response = await fetch(dataUrl(`data/prices/${encodeURIComponent(ticker)}.json`));
  if (!response.ok) throw new Error(`${ticker} 가격 파일이 없습니다. scripts/fetch_prices.py 를 실행하세요.`);
  const file = (await response.json()) as PriceFile;
  state.prices.set(ticker, file);
  return file;
}

function draw(price: PriceFile, item: CatalogItem | null, user: UserLeader | null): void {
  destroyChart();
  const host = stage.querySelector<HTMLElement>("#chart-host");
  if (!host || !state.index) return;
  const daily = columnsToBars(price.yahoo);
  const other = price.nasdaq && price.overlay_allowed !== false && state.showCompare ? columnsToBars(price.nasdaq) : [];
  const bundle = buildBundle(daily, other, price.scale_yahoo_over_nasdaq, state.index.date, state.index.close, price.eps || []);
  const validation = item ? validationByNo(item.no) : undefined;
  const measurement = validation?.measurement;
  const move: MoveBox =
    measurement && item?.data_coverage === "covers_move"
      ? { start: measurement.start_date, end: measurement.peak_date, low: measurement.start_low, high: measurement.peak_high }
      : null;
  if (state.localImage?.userPlaced && state.localImage.placedT0) {
    state.localImage = { ...state.localImage, baseT0: "", baseT1: "", baseHeight: 0 };
  } else if (state.localImage) {
    state.localImage = { ...state.localImage, baseT0: "", baseT1: "", baseTop: 0, baseHeight: 0, baseI0: 0, baseI1: 0, panIndex: 0, panY: 0, scaleX: 0.72, scaleY: 0.72 };
  }
  const annotation = user?.annotation && (user.annotation.pivot_price || user.annotation.base_start) ? user.annotation : null;
  state.chart = mountChart(host, bundle, state.interval, state.interval === "W" ? "hlc" : state.style, move, annotation, {
    compareOpacity: state.compareOpacity,
    annotationOpacity: state.annotationOpacity,
    threshold: state.threshold,
    useScale: state.useScale,
    showRs: state.showRs,
    showCompare: state.showCompare && Boolean(price.nasdaq) && price.overlay_allowed !== false,
    localImage: state.localImage,
    onLocalImage(geom) {
      state.localImage = geom;
      const sx = stage.querySelector<HTMLInputElement>("#imgsx");
      const sy = stage.querySelector<HTMLInputElement>("#imgsy");
      if (sx) sx.value = String(geom.scaleX);
      if (sy) sy.value = String(geom.scaleY);
      stage.querySelector("#imgmove")?.classList.toggle("on", geom.move);
    },
  });
  const readout = stage.querySelector<HTMLElement>("#readout")!;
  state.chart.setCursorListener((data) => {
    readout.innerHTML = data ? readoutHtml(data) : "";
  });
  const active = state.interval === "W" ? bundle.weekly : bundle.daily;
  applyPreset(active.map((bar) => bar.date), move);
  const anchor = measurement?.start_date || active[active.length - 1]?.date;
  const image = state.localImage;
  const chart = state.chart;
  // setRange is applied on the chart's next frame. Place the cursor and the
  // overlay after that, so the cursor scroll does not replace the preset and
  // a saved overlay can map onto the visible dates.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (state.chart !== chart) return;
      if (anchor && chart) {
        const index = nearestIndex(active.map((bar) => bar.date), anchor);
        chart.step(index - (active.length - 1));
      }
      if (image && chart && state.localImage === image && !image.baseT0) {
        chart.setLocalImage(image);
        if (state.localImage === image) state.localImage = chart.localImage();
      }
    });
  });
}

function applyPreset(dates: string[], move: MoveBox): void {
  if (!state.chart || !dates.length) return;
  const end = dates[dates.length - 1];
  if (state.preset === "move" && move) {
    state.chart.setRange(shift(move.start, -120), shift(move.end, 80));
    return;
  }
  if (state.preset === "all") {
    state.chart.setRange(dates[0], end);
    return;
  }
  if (state.preset === "custom" && state.customFrom && state.customTo) {
    state.chart.setRange(state.customFrom, state.customTo);
    return;
  }
  const years = state.preset === "1y" ? 1 : state.preset === "2y" ? 2 : 5;
  state.chart.setRange(shift(end, -365 * years), end);
}

function renderStage(): void {
  destroyChart();
  if (!state.catalog) return;
  if (state.view === "stats") {
    stage.innerHTML = statsHtml();
    return;
  }
  if (state.view === "add") {
    stage.innerHTML = addHtml();
    bindAdd();
    return;
  }
  const user = typeof state.selected === "string" ? state.users.find((item) => item.id === state.selected) : null;
  const item = typeof state.selected === "number" ? state.catalog.items.find((row) => row.no === state.selected) : null;
  if (!item && !user) {
    stage.innerHTML = `<p class="empty">왼쪽에서 종목을 고르세요.</p>`;
    return;
  }
  stage.innerHTML = item ? catalogStage(item) : userStage(user!);
  bindToolbar();
  bindChartResize();
  void loadAndDraw();
}

async function loadAndDraw(): Promise<void> {
  const user = typeof state.selected === "string" ? state.users.find((item) => item.id === state.selected) : null;
  const item = typeof state.selected === "number" ? state.catalog?.items.find((row) => row.no === state.selected) : null;
  const ticker = user?.ticker || item?.ticker_yahoo || "";
  if (!ticker || (item && item.data_coverage === "none")) return;
  try {
    const price = await loadPrice(ticker, user ?? null);
    if (!stage.querySelector("#chart-host")) return;
    draw(price, item || null, user ?? null);
  } catch (error) {
    const host = stage.querySelector("#chart-host");
    if (host) host.innerHTML = `<p class="empty">가격을 열지 못했습니다. ${esc(String(error))}</p>`;
  }
}

function catalogStage(item: CatalogItem): string {
  const validation = validationByNo(item.no);
  const canChart = item.data_coverage !== "none" && Boolean(item.ticker_yahoo);
  return `
    ${head(item.company, item.ticker_yahoo || item.ticker_hist || "티커 없음", item)}
    ${banners(item, validation)}
    ${canChart ? toolbarHtml(Boolean(validation?.measurement)) : ""}
    ${canChart ? `<div class="chart-wrap"${chartWrapAttr()}><div id="chart-host" class="chart-host"></div></div><div class="chart-resize" id="chart-resize" title="차트 높이를 조절합니다"></div><div class="readout" id="readout"></div>` : `<p class="empty">${item.tier === "book_chart_extra" ? "이 이름의 공개 일봉을 확인하지 못했습니다." : "이 상승 구간을 그릴 공개 일봉이 없습니다. 종목 추가로 직접 시계열을 넣을 수 있습니다."}</p>`}
    <div class="detail">${detailHtml(item, validation)}${epsPlaceholder()}</div>
    <p class="footer-note">주석과 구간은 공개 가격에 대한 우리 계산이거나, 카탈로그에 이미 적힌 값입니다. 오닐/IBD 책의 차트나 문장을 복제하지 않습니다. 베이스 패턴은 공개 출처에 이름이 있는 경우만 표시하며, 나머지는 비어 있습니다.</p>
  `;
}

function userStage(user: UserLeader): string {
  const checks = state.userPrices.get(user.ticker)
    ? checkUserAnnotation(columnsToBars(state.userPrices.get(user.ticker)!.yahoo), user.annotation)
    : [];
  return `
    <div class="stage-head"><div><h1>${esc(user.ticker)} ${esc(user.company)}</h1><p>이 브라우저에만 저장된 종목</p></div></div>
    <div class="banner">메모와 선택 주석은 우리 분석입니다. 시드 목록의 패턴을 추정해 채우지 않습니다.</div>
    ${toolbarHtml(false)}
    <div class="chart-wrap"${chartWrapAttr()}><div id="chart-host" class="chart-host"></div></div>
    <div class="chart-resize" id="chart-resize" title="차트 높이를 조절합니다"></div>
    <div class="readout" id="readout"></div>
    <div class="detail"><div><h2>우리 분석</h2>${annHtml(user.annotation)}${checks.map((check) => `<p><span class="badge ${check.status}">${esc(check.status)}</span> ${esc(check.detail)}</p>`).join("")}<p class="notes">${esc(state.lang === "ko" ? user.notes.ko : user.notes.en)}</p></div></div>
  `;
}

function head(company: string, ticker: string, item: CatalogItem): string {
  const supplement =
    item.tier === "supplement_post2008"
      ? `<span class="badge supplement">목록 외 · 2008 이후</span>`
      : item.tier === "book_chart_extra"
        ? `<span class="badge supplement">책 차트</span>`
        : `<span class="badge">핵심 목록</span>`;
  const meta =
    item.tier === "book_chart_extra"
      ? `${esc(item.sector.ko || "섹터 미상")} · 차트 이름만 추가 · 상승률 없음`
      : `${esc(item.sector.ko)} · ${esc(item.era_ko)} · ${item.move_start_year_source}`;
  return `<div class="stage-head"><div><h1>${esc(ticker)} ${esc(company)}</h1><p>${meta}</p></div><div>${supplement}<span class="badge ${esc(item.data_coverage)}">${esc(coverageLabel(item.data_coverage))}</span></div></div>`;
}

function banners(item: CatalogItem, validation: ValidationItem | undefined): string {
  const bits: string[] = [];
  if (item.tier === "supplement_post2008") {
    bits.push(`<div class="banner">이 종목은 책의 100개 목록에 없습니다. 상승률과 기간은 Yahoo 주봉으로 계산한 값이며 오닐/IBD 수치가 아닙니다.</div>`);
  }
  if (item.tier === "book_chart_extra") {
    bits.push(`<div class="banner">차트에 나온 회사 이름을 검색용으로 넣었습니다. 상승률, 매수·매도 표시, 책 문장은 넣지 않았습니다.</div>`);
  }
  if (item.data_coverage === "series_only") {
    bits.push(`<div class="banner ok">확인된 공개 티커의 일봉입니다. 특정 상승 구간은 표시하지 않습니다.</div>`);
  }
  if (item.data_coverage === "after_move_only") {
    bits.push(`<div class="banner bad">공개 일봉은 ${esc(item.data_yahoo_first_date || "이후")}부터입니다. 목록의 ${item.move_start_year_source}년 상승 구간은 이 차트에 없습니다.</div>`);
  }
  if (item.data_entity === "successor_entity") {
    bits.push(`<div class="banner bad">현재 티커는 승계 또는 별개 법인입니다. 과거 회사의 차트로 보지 않으며, 두 출처 겹침 검증을 하지 않습니다.</div>`);
  }
  if (item.data_coverage === "covers_move_unverified") {
    bits.push(`<div class="banner bad">시세는 있지만 목록의 상승률·주수가 재현되지 않아 구간 날짜를 비워 두었습니다. 음영을 그리지 않습니다.</div>`);
  }
  if (item.data_coverage === "none") {
    bits.push(`<div class="banner">상장폐지·합병 등으로 연속 시계열이 없습니다. 1960년 이전 구간은 살아남은 종목도 보통 1962–1972년에야 일봉이 시작됩니다.</div>`);
  }
  if (validation?.second_source?.status === "missing" && item.data_coverage !== "none") {
    bits.push(`<div class="banner">비교 시계열이 없습니다. Stooq CSV는 이 환경에서 거부되었고, Nasdaq도 비어 있습니다. Yahoo만 표시합니다.</div>`);
  }
  if (validation?.second_source?.status === "skipped_successor") {
    bits.push(`<div class="banner">승계 티커라 Nasdaq 겹침 검증을 건너뛰었습니다.</div>`);
  }
  const scale = validation?.second_source?.scale_yahoo_over_nasdaq;
  if (scale && Math.abs(scale - 1) > 0.02) {
    bits.push(`<div class="banner ok">Nasdaq 종가에 중앙 비율 ${scale.toFixed(3)}을 곱해 눈금을 맞춥니다. 잔차가 임계값을 넘으면 봉 아래에 표시합니다.</div>`);
  }
  return `<div class="banners">${bits.join("")}</div>`;
}

function chartWrapAttr(): string {
  return state.chartHeight ? ` style="height:${Math.round(state.chartHeight)}px"` : "";
}

function bindChartResize(): void {
  const handle = stage.querySelector<HTMLElement>("#chart-resize");
  const wrap = stage.querySelector<HTMLElement>(".chart-wrap");
  if (!handle || !wrap) return;
  handle.addEventListener("mousedown", (event) => {
    event.preventDefault();
    const startY = event.clientY;
    const startH = wrap.getBoundingClientRect().height;
    const move = (ev: MouseEvent) => {
      const next = Math.round(Math.min(window.innerHeight * 0.9, Math.max(240, startH + ev.clientY - startY)));
      wrap.style.height = `${next}px`;
      state.chartHeight = next;
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  });
}

function toolbarHtml(hasMove: boolean): string {
  const preset = (id: string, label: string) =>
    `<button type="button" data-preset="${id}" class="${state.preset === id ? "on" : ""}">${label}</button>`;
  return `<div class="toolbar">
    <button type="button" data-interval="W" class="${state.interval === "W" ? "on" : ""}">주봉 HLC</button>
    <button type="button" data-interval="D" class="${state.interval === "D" ? "on" : ""}">일봉</button>
    ${state.interval === "D" ? `<button type="button" data-style="candle" class="${state.style === "candle" ? "on" : ""}">캔들</button><button type="button" data-style="hlc" class="${state.style === "hlc" ? "on" : ""}">HLC</button>` : ""}
    ${preset("1y", "1년")}${preset("2y", "2년")}${preset("5y", "5년")}${hasMove ? preset("move", "상승 구간") : ""}${preset("all", "전체")}
    <button type="button" data-zoom="0.75">확대</button>
    <button type="button" data-zoom="1.25">축소</button>
    <button type="button" data-pan="-8">◀</button>
    <button type="button" data-pan="8">▶</button>
    <label>비교 <input id="cmp" type="range" min="0" max="1" step="0.05" value="${state.compareOpacity}" /></label>
    <label>구간 <input id="ann" type="range" min="0" max="1" step="0.05" value="${state.annotationOpacity}" /></label>
    <label>차이 ${state.threshold}% <input id="thr" type="range" min="0.5" max="10" step="0.5" value="${state.threshold}" /></label>
    <button type="button" id="scale" class="${state.useScale ? "on" : ""}">스케일 보정</button>
    <button type="button" id="rs" class="${state.showRs ? "on" : ""}">RS 신고점</button>
    <label>부터 <input id="from" type="date" value="${state.customFrom}" /></label>
    <label>까지 <input id="to" type="date" value="${state.customTo}" /></label>
    <button type="button" id="apply-range">범위 적용</button>
    <button type="button" id="imgpick">내 이미지 고르기</button>
    <input id="imgfile" type="file" accept="image/*" hidden />
    <label>불투명도 <input id="imgop" type="range" min="0.05" max="1" step="0.05" value="${state.localImage?.opacity ?? 0.55}" ${state.localImage ? "" : "disabled"} /></label>
    <label>가로 <input id="imgsx" type="range" min="0.08" max="8" step="0.01" value="${state.localImage?.scaleX ?? 0.72}" ${state.localImage ? "" : "disabled"} /></label>
    <label>세로 <input id="imgsy" type="range" min="0.08" max="8" step="0.01" value="${state.localImage?.scaleY ?? 0.72}" ${state.localImage ? "" : "disabled"} /></label>
    <button type="button" id="imgmove" class="${state.localImage?.move ? "on" : ""}" ${state.localImage ? "" : "disabled"}>위치 맞추기</button>
    <button type="button" id="imghide" ${state.localImage ? "" : "disabled"}>${state.localImage?.hidden ? "이미지 보이기" : "이미지 숨기기"}</button>
    <button type="button" id="imgclear" ${state.localImage ? "" : "disabled"}>이미지 제거</button>
    <span class="hint">이미지를 끌어 옮기고, 모서리와 변을 잡아 크기를 바꿉니다. 이 컴퓨터에서 고른 파일만 겹칩니다.</span>
  </div>`;
}

function refreshToolbar(): void {
  const bar = stage.querySelector(".toolbar");
  if (!bar || !state.catalog) return;
  const item = typeof state.selected === "number" ? state.catalog.items.find((row) => row.no === state.selected) : null;
  const hasMove = Boolean(item && validationByNo(item.no)?.measurement);
  bar.outerHTML = toolbarHtml(hasMove);
  bindToolbar();
}

function bindToolbar(): void {
  stage.querySelector(".toolbar")?.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest("button");
    if (!button) return;
    if (button.dataset.interval) {
      state.interval = button.dataset.interval as "W" | "D";
      rerenderChart();
    } else if (button.dataset.style) {
      state.style = button.dataset.style as "hlc" | "candle";
      rerenderChart();
    } else if (button.dataset.preset) {
      state.preset = button.dataset.preset;
      rerenderChart();
    } else if (button.dataset.zoom) {
      state.chart?.zoom(Number(button.dataset.zoom));
    } else if (button.dataset.pan) {
      state.chart?.pan(Number(button.dataset.pan));
    } else if (button.id === "scale") {
      state.useScale = !state.useScale;
      rerenderChart();
    } else if (button.id === "rs") {
      state.showRs = !state.showRs;
      state.chart?.setShowRs(state.showRs);
      button.classList.toggle("on", state.showRs);
    } else if (button.id === "apply-range") {
      state.customFrom = stage.querySelector<HTMLInputElement>("#from")!.value;
      state.customTo = stage.querySelector<HTMLInputElement>("#to")!.value;
      state.preset = "custom";
      state.chart?.setRange(state.customFrom, state.customTo);
    } else if (button.id === "imgpick") {
      stage.querySelector<HTMLInputElement>("#imgfile")?.click();
    } else if (button.id === "imgmove" && state.localImage) {
      state.localImage.move = !state.localImage.move;
      state.chart?.setLocalImage(state.localImage);
      button.classList.toggle("on", state.localImage.move);
    } else if (button.id === "imghide" && state.localImage) {
      state.localImage.hidden = !state.localImage.hidden;
      state.chart?.setLocalImage(state.localImage);
      button.textContent = state.localImage.hidden ? "이미지 보이기" : "이미지 숨기기";
    } else if (button.id === "imgclear" && state.localImage) {
      URL.revokeObjectURL(state.localImage.url);
      state.localImage = null;
      state.chart?.setLocalImage(null);
      refreshToolbar();
    }
  });
  stage.querySelector<HTMLInputElement>("#imgfile")?.addEventListener("change", (event) => {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    if (state.localImage) URL.revokeObjectURL(state.localImage.url);
    state.chart?.setLocalImage(null);
    state.localImage = {
      url: URL.createObjectURL(file),
      opacity: state.localImage?.opacity ?? 0.55,
      hidden: false,
      move: true,
      baseT0: "",
      baseT1: "",
      baseTop: 0,
      baseHeight: 0,
      baseI0: 0,
      baseI1: 0,
      scaleX: 0.72,
      scaleY: 0.72,
      panIndex: 0,
      panY: 0,
      userPlaced: false,
      placedT0: "",
      placedT1: "",
      placedTop: 0,
      placedHeight: 0,
    };
    state.chart?.setLocalImage(state.localImage);
    state.localImage = state.chart?.localImage() ?? state.localImage;
    (event.target as HTMLInputElement).value = "";
    refreshToolbar();
  });
  stage.querySelector<HTMLInputElement>("#imgop")?.addEventListener("input", (event) => {
    if (!state.localImage) return;
    state.localImage.opacity = Number((event.target as HTMLInputElement).value);
    state.chart?.setLocalImage(state.localImage);
  });
  stage.querySelector<HTMLInputElement>("#imgsx")?.addEventListener("input", (event) => {
    if (!state.localImage) return;
    state.localImage.scaleX = Number((event.target as HTMLInputElement).value);
    state.localImage.userPlaced = true;
    state.chart?.setLocalImage(state.localImage);
  });
  stage.querySelector<HTMLInputElement>("#imgsy")?.addEventListener("input", (event) => {
    if (!state.localImage) return;
    state.localImage.scaleY = Number((event.target as HTMLInputElement).value);
    state.localImage.userPlaced = true;
    state.chart?.setLocalImage(state.localImage);
  });
  stage.querySelector<HTMLInputElement>("#cmp")?.addEventListener("input", (event) => {
    state.compareOpacity = Number((event.target as HTMLInputElement).value);
    state.chart?.setOpacity(state.compareOpacity, state.annotationOpacity);
  });
  stage.querySelector<HTMLInputElement>("#ann")?.addEventListener("input", (event) => {
    state.annotationOpacity = Number((event.target as HTMLInputElement).value);
    state.chart?.setOpacity(state.compareOpacity, state.annotationOpacity);
  });
  stage.querySelector<HTMLInputElement>("#thr")?.addEventListener("change", (event) => {
    state.threshold = Number((event.target as HTMLInputElement).value);
    rerenderChart();
  });
}

function rerenderChart(): void {
  if (state.selected == null) return;
  void select(state.selected);
}

function detailHtml(item: CatalogItem, validation: ValidationItem | undefined): string {
  const note = state.lang === "ko" ? item.notes.ko : item.notes.en;
  const status = state.lang === "ko" ? item.status.ko : item.status.en;
  const meas = validation?.measurement;
  const stats = validation?.stats;
  const second = validation?.second_source;
  const pattern = item.base_pattern ? esc(item.base_pattern) : "없음";
  return `<div>
    <h2>카탈로그 · ${state.lang === "ko" ? "노트 KO" : "노트 EN"}</h2>
    <dl>
      <dt>번호</dt><dd class="num">${item.no}</dd>
      <dt>역사적 티커</dt><dd>${esc(item.ticker_hist || "—")} ${item.ticker_hist_verified ? "" : "(불확실)"}</dd>
      <dt>Yahoo 티커</dt><dd>${esc(item.ticker_yahoo || "—")}</dd>
      <dt>목록 상승률</dt><dd class="num">${item.gain_pct ? Math.round(item.gain_pct).toLocaleString("en-US") + "%" : "—"} ${item.gain_pct_range ? `(${esc(item.gain_pct_range)})` : ""}</dd>
      <dt>목록 주수</dt><dd class="num">${item.duration_weeks || "—"}</dd>
      <dt>시작·고점 월</dt><dd>${esc(item.move_start_ym || "—")} → ${esc(item.move_peak_ym || "—")}</dd>
      <dt>재계산</dt><dd>${meas ? `<span class="num">${meas.gain_pct.toFixed(1)}% / ${meas.weeks}주</span> · ${esc(meas.start_date)} 저점 ${fmt(meas.start_low)} → ${esc(meas.peak_date)} 고점 ${fmt(meas.peak_high)}` : "구간 없음"}</dd>
      <dt>검증</dt><dd><span class="badge ${esc(validation?.badge || item.data_coverage)}">${esc(badgeLabel(validation?.badge || item.data_coverage))}</span></dd>
      <dt>저점 주 10주 이격</dt><dd class="num">${stats?.low_week_dist_ma10_pct == null ? "—" : fmtPct(stats.low_week_dist_ma10_pct)}</dd>
      <dt>저점 주 40주 이격</dt><dd class="num">${stats?.low_week_dist_ma40_pct == null ? "—" : fmtPct(stats.low_week_dist_ma40_pct)}</dd>
      <dt>저점 주 거래량</dt><dd class="num">${stats?.low_week_volume_vs_prior10_pct == null ? "—" : fmtPct(stats.low_week_volume_vs_prior10_pct)} <small>직전 10주 평균 대비. 돌파일이 아님.</small></dd>
      <dt>2차 출처</dt><dd>${secondText(second ?? null)}</dd>
      <dt>패턴</dt><dd>${pattern}</dd>
      <dt>신뢰도</dt><dd>${esc(item.confidence)}</dd>
      <dt>상태</dt><dd>${esc(status)}</dd>
      <dt>산출 근거</dt><dd>${esc(item.gain_basis)}</dd>
      <dt>맞음</dt><dd>${esc(item.fit || "—")}</dd>
    </dl>
    <p class="notes">${esc(note)}</p>
    <p>${(item.sources || []).slice(0, 4).map((url) => `<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(host(url))}</a>`).join(" · ")}</p>
  </div>`;
}

function epsPlaceholder(): string {
  return `<div><h2>분기 EPS</h2><div id="eps-slot"><p class="summary">차트를 열면 커서 날짜 이전에 제출된 SEC 수치만 표시합니다. 없으면 비어 있습니다.</p></div></div>`;
}

function readoutHtml(data: import("./types").Readout): string {
  const epsSlot = document.querySelector("#eps-slot");
  if (epsSlot) {
    epsSlot.innerHTML = data.eps
      ? `<dl><dt>제출</dt><dd>${esc(data.eps.filed || "—")} ${esc(data.eps.fp)} ${data.eps.derived_from_ytd ? "(YTD 차분)" : ""}</dd><dt>EPS</dt><dd class="num">${data.eps.eps}</dd><dt>회계기말</dt><dd>${esc(data.eps.fiscal_end)}</dd><dt>출처</dt><dd>${esc(data.eps.source)}</dd></dl>`
      : `<p class="summary">이 날짜 이전에 제출된 분기 EPS가 없습니다.</p>`;
  }
  const cell = (label: string, value: string) => `<div><span>${label}</span><strong class="num">${value}</strong></div>`;
  return [
    cell("날짜", data.date),
    cell("시가", fmt(data.open)),
    cell("고가", fmt(data.high)),
    cell("저가", fmt(data.low)),
    cell("종가", fmt(data.close)),
    cell("거래량", fmtVol(data.volume)),
    cell(data.primaryLabel, data.volVsPrimary == null ? "—" : fmtPct(data.volVsPrimary)),
    cell("50일 평균 대비", data.volVs50 == null ? "—" : fmtPct(data.volVs50)),
    cell("10주 평균 대비", data.volVs10w == null ? "—" : fmtPct(data.volVs10w)),
    cell("10주 이평 이격", data.dist10w == null ? "—" : fmtPct(data.dist10w)),
    cell("40주 이평 이격", data.dist40w == null ? "—" : fmtPct(data.dist40w)),
    cell("RS (100=시작)", data.rsIndexed == null ? "—" : data.rsIndexed.toFixed(1) + (data.rsNewHigh ? " 신고점" : "")),
    cell("RS 비율", data.rsRaw == null ? "—" : data.rsRaw.toFixed(4)),
    cell("분기 EPS", data.eps ? String(data.eps.eps) : "없음"),
    cell("Yahoo 종가", fmt(data.yahooClose)),
    cell("Nasdaq 종가", data.otherClose == null ? "—" : fmt(data.otherClose)),
    cell("원시 차이", data.rawDiffPct == null ? "—" : fmtPct(data.rawDiffPct)),
    cell("보정 차이", data.alignedDiffPct == null ? "—" : fmtPct(data.alignedDiffPct) + (data.flagged ? " 초과" : "")),
    ...data.distDaily.map((item) => cell(item.label + " 이격", item.value == null ? "—" : fmtPct(item.value))),
  ].join("");
}

function statsHtml(): string {
  const validation = state.validation;
  if (!validation) return `<p class="empty">reports/validation.json 이 없습니다. python3 scripts/validate_leaders.py 를 실행하세요.</p>`;
  const badges = validation.summary.badges;
  const med = validation.summary.medians;
  const rows = validation.items
    .filter((item) => item.measurement)
    .map((item) => {
      const catalog = state.catalog?.items.find((row) => row.no === item.no);
      return `<tr>
        <td class="num">${item.no}</td>
        <td>${esc(item.ticker || "")}</td>
        <td>${esc(item.company)}${item.tier === "supplement_post2008" ? ` <span class="badge supplement">목록 외</span>` : ""}</td>
        <td><span class="badge ${esc(item.badge)}">${esc(badgeLabel(item.badge))}</span></td>
        <td class="num">${Math.round(item.listed_gain_pct).toLocaleString("en-US")}%</td>
        <td class="num">${item.measurement!.gain_pct.toFixed(1)}%</td>
        <td class="num">${item.listed_weeks}</td>
        <td class="num">${item.measurement!.weeks}</td>
        <td class="num">${item.stats?.low_week_dist_ma10_pct ?? "—"}</td>
        <td>${esc(item.second_source?.status || "—")}</td>
        <td>${esc(catalog?.era || "")}</td>
      </tr>`;
    })
    .join("");
  return `
    <div class="cards">
      <div class="card"><span>재현 통과</span><strong class="num">${badges.pass ?? 0}</strong></div>
      <div class="card"><span>주의</span><strong class="num">${badges.warn ?? 0}</strong></div>
      <div class="card"><span>불일치</span><strong class="num">${badges.fail ?? 0}</strong></div>
      <div class="card"><span>중앙 상승률</span><strong class="num">${med.computed_gain_pct ?? "—"}%</strong></div>
      <div class="card"><span>중앙 주수</span><strong class="num">${med.computed_weeks ?? "—"}</strong></div>
      <div class="card"><span>저점주 10주 이격 중앙</span><strong class="num">${med.low_week_dist_ma10_pct ?? "—"}%</strong></div>
      <div class="card"><span>데이터 없음</span><strong class="num">${badges.no_data ?? 0}</strong></div>
      <div class="card"><span>이후만 / 미확인</span><strong class="num">${badges.after_move_only ?? 0} / ${badges.unverified ?? 0}</strong></div>
    </div>
    <div class="footer-note">${esc(validation.method)}</div>
    <div style="padding:0 14px 24px; overflow:auto">
      <table>
        <thead><tr><th>no</th><th>티커</th><th>회사</th><th>배지</th><th>목록 %</th><th>계산 %</th><th>목록 주</th><th>계산 주</th><th>10주 이격</th><th>2차 출처</th><th>시대</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function addHtml(): string {
  if (staticHost) {
    return `
      <div class="stage-head"><div><h1>종목 추가</h1><p>이 공개 페이지에서는 새 시세를 받아올 수 없습니다.</p></div></div>
      <div class="banner">GitHub Pages에는 시세 서버가 없습니다. 새 티커는 저장소에서 <code>python3 scripts/fetch_one.py TICKER</code>로 받은 뒤 데이터를 넣고 다시 배포해야 합니다. 이 브라우저에 이미 저장된 메모와 주석은 그대로 둡니다.</div>
      <p class="footer-note">저장된 항목이 있으면 왼쪽 목록의 ‘내 종목’에서 열 수 있습니다. JSON으로 내려받으려면 아래 버튼을 쓰세요.</p>
      <form class="form"><button type="button" id="export-users">저장된 주석 JSON 받기</button></form>
    `;
  }
  return `
    <div class="stage-head"><div><h1>종목 추가</h1><p>이 브라우저에 저장됩니다. 시드 목록은 바뀌지 않습니다.</p></div></div>
    <form class="form" id="add-form">
      <div class="row2">
        <label>티커<input name="ticker" required placeholder="AAPL 또는 005930.KS" /></label>
        <label>회사명<input name="company" placeholder="영문 이름" /></label>
      </div>
      <label>섹터<input name="sector" /></label>
      <label>메모 (한국어)<textarea name="ko" rows="3"></textarea></label>
      <label>Notes (English)<textarea name="en" rows="3"></textarea></label>
      <p class="summary">아래는 선택입니다. 비우면 패턴을 만들지 않습니다. 채우면 우리 분석으로만 표시됩니다.</p>
      <div class="row2">
        <label>베이스 유형<input name="base_pattern" placeholder="비워 두기" /></label>
        <label>신뢰도<select name="confidence"><option>low</option><option>med</option><option>high</option></select></label>
      </div>
      <div class="row2">
        <label>베이스 시작<input name="base_start" type="date" /></label>
        <label>베이스 끝<input name="base_end" type="date" /></label>
      </div>
      <div class="row2">
        <label>피벗<input name="pivot_price" type="number" step="0.0001" /></label>
        <label>돌파일<input name="breakout_date" type="date" /></label>
      </div>
      <label>고점일<input name="peak_date" type="date" /></label>
      <div style="display:flex; gap:8px">
        <button class="primary" type="submit">가져와서 저장</button>
        <button type="button" id="export-users">JSON 받기</button>
      </div>
      <p id="add-msg" class="summary"></p>
    </form>
    <p class="footer-note">개발 서버(<code>npm run dev</code>)에서는 Yahoo와 Nasdaq을 바로 받습니다. 정적 화면에서 실패하면 <code>python3 scripts/fetch_one.py TICKER</code> 를 실행하세요. 승계 티커 DD, KALU, SKY, L 은 겹침 검증을 하지 않습니다.</p>
  `;
}

function bindAdd(): void {
  stage.querySelector("#export-users")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ leaders: state.users, prices: Object.fromEntries(state.userPrices) }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "user-leaders.json";
    link.click();
    URL.revokeObjectURL(url);
  });
  stage.querySelector<HTMLFormElement>("#add-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const ticker = String(data.get("ticker") || "").trim().toUpperCase();
    const msg = stage.querySelector("#add-msg")!;
    msg.textContent = "가격을 받는 중…";
    try {
      const response = await fetch(`/api/fetch?symbol=${encodeURIComponent(ticker)}`);
      const payload = await response.json();
      if (!response.ok || !payload.yahoo) {
        throw new Error(payload.error || payload.errors?.join("; ") || "가져오기 실패");
      }
      const file: PriceFile = {
        symbol: ticker,
        price_basis: "split_adjusted_not_dividend_adjusted",
        scale_yahoo_over_nasdaq: null,
        overlay_allowed: !["DD", "KALU", "SKY", "L"].includes(ticker),
        yahoo: payload.yahoo,
        nasdaq: payload.nasdaq,
        eps: payload.eps || [],
      };
      const annotation: UserAnnotation = {
        base_pattern: String(data.get("base_pattern") || "") || undefined,
        base_start: String(data.get("base_start") || "") || undefined,
        base_end: String(data.get("base_end") || "") || undefined,
        pivot_price: data.get("pivot_price") ? Number(data.get("pivot_price")) : undefined,
        breakout_date: String(data.get("breakout_date") || "") || undefined,
        peak_date: String(data.get("peak_date") || "") || undefined,
      };
      const leader: UserLeader = {
        id: `u-${ticker}-${Date.now()}`,
        origin: "user",
        ticker,
        company: String(data.get("company") || ticker),
        sector: String(data.get("sector") || ""),
        notes: { ko: String(data.get("ko") || ""), en: String(data.get("en") || "") },
        confidence: String(data.get("confidence") || "low"),
        annotation,
        savedAt: new Date().toISOString(),
      };
      state.users.push(leader);
      state.userPrices.set(ticker, file);
      persistUsers();
      msg.textContent = "저장했습니다. 목록의 ‘내 종목’에서 엽니다.";
      state.selected = leader.id;
      state.tier = "all";
      renderSidebar();
    } catch (error) {
      msg.textContent = `실패: ${String(error)}. 오프라인이면 python3 scripts/fetch_one.py ${ticker} 를 실행하세요.`;
    }
  });
}

function persistUsers(): void {
  localStorage.setItem(USER_KEY, JSON.stringify(state.users));
  try {
    localStorage.setItem(PRICE_KEY, JSON.stringify(Object.fromEntries(state.userPrices)));
  } catch {
    sessionStorage.setItem("ml.userPrices.memory", "1");
  }
}

function loadUsers(): UserLeader[] {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || "[]") as UserLeader[];
  } catch {
    return [];
  }
}
function loadUserPrices(): Map<string, PriceFile> {
  try {
    const raw = JSON.parse(localStorage.getItem(PRICE_KEY) || "{}") as Record<string, PriceFile>;
    return new Map(Object.entries(raw));
  } catch {
    return new Map();
  }
}

function destroyChart(): void {
  state.chart?.destroy();
  state.chart = null;
}

function coverageLabel(value: string): string {
  return (
    {
      covers_move: "구간 차트 가능",
      covers_move_unverified: "데이터 있음 · 구간 미확인",
      after_move_only: "이동 이후 데이터만",
      series_only: "공개 시세",
      none: "공개 데이터 없음",
    } as Record<string, string>
  )[value] || value;
}
function badgeLabel(value: string): string {
  return (
    {
      pass: "재현",
      warn: "주의",
      fail: "불일치",
      unverified: "미확인",
      after_move_only: "이후만",
      no_data: "없음",
      missing_prices: "가격 없음",
      no_window: "구간 없음",
      no_window_in_data: "구간 밖",
      series_only: "시세만",
      covers_move: "구간",
      covers_move_unverified: "미확인",
      none: "없음",
    } as Record<string, string>
  )[value] || value;
}
function secondText(second: ValidationItem["second_source"]): string {
  if (!second) return "—";
  const label =
    {
      missing: "없음 (Yahoo만)",
      skipped_successor: "건너뜀 (승계 티커)",
      no_overlap: "상승 구간 안에 비교 일봉이 거의 없음",
      pass: "양호",
      warn: "주의",
      fail: "차이 큼",
    }[second.status] || second.status;
  const median = second.median_abs_pct == null ? "" : ` · 중앙 절대차 ${second.median_abs_pct.toFixed(2)}%`;
  const flags = second.flagged_bars == null ? "" : ` · 임계 초과 ${second.flagged_bars}봉`;
  return `${label}${median}${flags}`;
}
function annHtml(annotation: UserAnnotation): string {
  return `<dl>
    <dt>패턴</dt><dd>${esc(annotation.base_pattern || "없음")}</dd>
    <dt>베이스</dt><dd>${esc(annotation.base_start || "—")} → ${esc(annotation.base_end || "—")}</dd>
    <dt>피벗</dt><dd class="num">${annotation.pivot_price ?? "—"}</dd>
    <dt>돌파일</dt><dd>${esc(annotation.breakout_date || "—")}</dd>
    <dt>고점일</dt><dd>${esc(annotation.peak_date || "—")}</dd>
  </dl>`;
}
function fmt(value: number): string {
  const digits = Math.abs(value) >= 100 ? 2 : Math.abs(value) >= 1 ? 2 : 4;
  return value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
function fmtPct(value: number): string {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
}
function fmtVol(value: number): string {
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  return Math.round(value).toLocaleString("en-US");
}
function esc(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] || ch);
}
function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
function shift(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

void boot();
