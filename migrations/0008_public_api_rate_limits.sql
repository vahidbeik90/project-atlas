CREATE TABLE IF NOT EXISTS public_api_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  requests INTEGER NOT NULL DEFAULT 0,
  window_started_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_public_api_rate_limits_window
  ON public_api_rate_limits(window_started_at);

CREATE TABLE IF NOT EXISTS source_api_budget (
  bucket_key TEXT PRIMARY KEY,
  requests INTEGER NOT NULL DEFAULT 0,
  window_started_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_source_api_budget_window
  ON source_api_budget(window_started_at);
