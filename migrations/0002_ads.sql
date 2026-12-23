CREATE TABLE IF NOT EXISTS ad_creatives (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  placement TEXT NOT NULL CHECK (placement IN ('home_top','feed_inline','detail_sidebar','detail_related','preroll')),
  format TEXT NOT NULL CHECK (format IN ('banner','video')),
  image_url TEXT,
  target_url TEXT NOT NULL,
  media_url TEXT,
  skip_after_seconds INTEGER NOT NULL DEFAULT 5,
  enabled INTEGER NOT NULL DEFAULT 0,
  countries_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_creatives_placement_enabled ON ad_creatives(placement, enabled, updated_at DESC);
CREATE TABLE IF NOT EXISTS ad_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creative_id TEXT NOT NULL,
  placement TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('impression','click','skip','complete','continue')),
  country_code TEXT NOT NULL DEFAULT 'XX',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_events_created ON ad_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_events_campaign ON ad_events(creative_id, event_type, created_at DESC);
