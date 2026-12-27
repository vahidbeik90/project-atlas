CREATE TABLE IF NOT EXISTS outbound_click_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  clicks INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_outbound_click_rate_limits_window ON outbound_click_rate_limits(window_started_at);
