CREATE TABLE IF NOT EXISTS video_outbound_stats (
  video_id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  thumbnail_url TEXT,
  duration TEXT,
  source_site TEXT,
  source_host TEXT NOT NULL,
  source_views INTEGER,
  clicks_total INTEGER NOT NULL DEFAULT 0 CHECK (clicks_total >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_clicked_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_video_outbound_stats_clicks
  ON video_outbound_stats(clicks_total DESC, last_clicked_at DESC);
CREATE TABLE IF NOT EXISTS video_outbound_click_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL,
  source_host TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'XX',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_video_outbound_click_events_created
  ON video_outbound_click_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_outbound_click_events_video
  ON video_outbound_click_events(video_id, created_at DESC);
