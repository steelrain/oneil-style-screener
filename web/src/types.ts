export type Coverage = "covers_move" | "covers_move_unverified" | "after_move_only" | "none" | string;

export type Lang = "ko" | "en";

export type CatalogItem = {
  no: number;
  tier: string;
  ticker_hist: string;
  ticker_yahoo: string;
  company: string;
  era: string;
  era_ko: string;
  move_start_year_source: number;
  move_start_ym: string;
  move_peak_ym: string;
  duration_weeks: number;
  gain_pct: number;
  gain_pct_range: string;
  gain_basis: string;
  in_book_per_public_source: boolean;
  in_book_source_url: string;
  base_pattern: string;
  data_yahoo_first_date: string;
  data_coverage: Coverage;
  data_entity: string;
  data_verified_vs_source: boolean;
  fit: string;
  confidence: string;
  ticker_hist_verified: boolean;
  sources: string[];
  public_data: string;
  notes: { en: string; ko: string };
  status: { en: string; ko: string };
  sector: { en: string; ko: string };
};

export type CatalogFile = {
  meta: {
    generated: string;
    description: string;
    list_source: string;
    data_sources?: Record<string, string>;
  };
  items: CatalogItem[];
};

export type Measurement = {
  start_date: string;
  start_low: number;
  peak_date: string;
  peak_high: number;
  gain_pct: number;
  weeks: number;
  gain_status: string;
  weeks_status: string;
};

export type ValidationItem = {
  no: number;
  ticker: string | null;
  company: string;
  tier: string;
  data_coverage: string;
  data_entity: string;
  badge: string;
  listed_gain_pct: number;
  listed_weeks: number;
  base_pattern: string;
  measurement: Measurement | null;
  stats: {
    computed_gain_pct: number;
    computed_weeks: number;
    gain_diff_pp: number;
    weeks_diff: number;
    low_week_dist_ma10_pct: number | null;
    low_week_dist_ma40_pct: number | null;
    low_week_volume_vs_prior10_pct: number | null;
    peak_week_volume_vs_prior10_pct: number | null;
  } | null;
  second_source: {
    status: string;
    overlap_bars?: number;
    median_abs_pct?: number | null;
    flagged_bars?: number;
    flagged_share?: number;
    threshold_pct?: number;
    scale_yahoo_over_nasdaq?: number | null;
  } | null;
};

export type ValidationFile = {
  generated: string;
  method: string;
  price_basis: string;
  second_source: string;
  summary: {
    rows: number;
    core: number;
    supplement: number;
    badges: Record<string, number>;
    second_source: Record<string, number>;
    medians: Record<string, number | null>;
  };
  items: ValidationItem[];
};

export type Columns = {
  date: string[];
  open: number[];
  high: number[];
  low: number[];
  close: number[];
  volume: number[];
};

export type EpsPoint = {
  fiscal_end: string;
  filed: string | null;
  fp: string;
  form?: string;
  eps: number;
  concept?: string;
  derived_from_ytd?: boolean;
  source: string;
};

export type PriceFile = {
  symbol: string;
  price_basis: string;
  volume_basis?: string;
  scale_yahoo_over_nasdaq: number | null;
  overlay_allowed: boolean;
  yahoo: Columns;
  nasdaq: Columns | null;
  eps: EpsPoint[];
};

export type IndexFile = {
  symbol: string;
  source: string;
  date: string[];
  close: number[];
};

export type UserAnnotation = {
  base_pattern?: string;
  base_start?: string;
  base_end?: string;
  pivot_price?: number;
  breakout_date?: string;
  peak_date?: string;
};

export type UserLeader = {
  id: string;
  origin: "user";
  ticker: string;
  company: string;
  sector: string;
  notes: { ko: string; en: string };
  confidence: string;
  annotation: UserAnnotation;
  savedAt: string;
};

export type Bar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type Readout = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  volVsPrimary: number | null;
  primaryLabel: string;
  volVs50: number | null;
  volVs10w: number | null;
  dist10w: number | null;
  dist40w: number | null;
  distDaily: { label: string; value: number | null }[];
  rsRaw: number | null;
  rsIndexed: number | null;
  rsNewHigh: boolean;
  eps: EpsPoint | null;
  yahooClose: number;
  otherClose: number | null;
  rawDiffPct: number | null;
  alignedDiffPct: number | null;
  flagged: boolean;
};
