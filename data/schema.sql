-- Market leaders cache. Prices are split-adjusted and NOT dividend-adjusted,
-- so they stay comparable to a second public source and to traded levels.
-- Volume is split-adjusted when the source provides split events (Yahoo).
-- Nasdaq volume is stored as published by the Nasdaq chart API.
--
-- Adding a market later (including KRX):
--   symbol       our key, e.g. AAPL or 005930.KS
--   market       US | KR | ...
--   currency     USD | KRW | ...
--   source       yahoo | nasdaq | manual
-- Korean listings can use ticker_yahoo like 005930.KS. Nasdaq overlay applies
-- only to plain US symbols; leave source rows absent rather than inventing them.

CREATE TABLE IF NOT EXISTS symbols (
  symbol TEXT PRIMARY KEY,
  market TEXT NOT NULL DEFAULT 'US',
  currency TEXT NOT NULL DEFAULT 'USD',
  yahoo_symbol TEXT,
  nasdaq_symbol TEXT,
  asset_class TEXT,
  overlay_allowed INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS price_bars (
  source TEXT NOT NULL,
  symbol TEXT NOT NULL,
  date TEXT NOT NULL,
  open REAL,
  high REAL,
  low REAL,
  close REAL,
  volume REAL,
  adj_close REAL,
  PRIMARY KEY (source, symbol, date)
);

CREATE TABLE IF NOT EXISTS eps (
  symbol TEXT NOT NULL,
  fiscal_end TEXT NOT NULL,
  filed TEXT,
  fp TEXT,
  form TEXT,
  eps REAL,
  concept TEXT,
  derived_from_ytd INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL,
  PRIMARY KEY (symbol, fiscal_end, source)
);

CREATE TABLE IF NOT EXISTS leaders (
  no INTEGER PRIMARY KEY,
  payload TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_price_symbol ON price_bars (symbol, date);
