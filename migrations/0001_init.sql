PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS videos (
  provider_id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  thumbnail_url TEXT,
  embed_url TEXT,
  duration TEXT,
  duration_seconds INTEGER,
  published_at TEXT,
  last_updated TEXT,
  orientation TEXT,
  content_type TEXT,
  resolution TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]',
  tags_slugs_json TEXT NOT NULL DEFAULT '[]',
  categories_json TEXT NOT NULL DEFAULT '[]',
  performers_json TEXT NOT NULL DEFAULT '[]',
  studio_json TEXT,
  views INTEGER,
  metadata_json TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  first_seen_at TEXT NOT NULL,
  last_checked_at TEXT NOT NULL,
  removed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_videos_active_published ON videos(is_active, published_at DESC, provider_id DESC);
CREATE INDEX IF NOT EXISTS idx_videos_active_updated ON videos(is_active, last_updated DESC);
CREATE INDEX IF NOT EXISTS idx_videos_active_views ON videos(is_active, views DESC);
CREATE INDEX IF NOT EXISTS idx_videos_duration ON videos(is_active, duration_seconds);
CREATE INDEX IF NOT EXISTS idx_videos_orientation ON videos(is_active, orientation);
CREATE INDEX IF NOT EXISTS idx_videos_content_type ON videos(is_active, content_type);
CREATE INDEX IF NOT EXISTS idx_videos_slug ON videos(slug);

CREATE TABLE IF NOT EXISTS catalogue_sync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mode TEXT NOT NULL DEFAULT 'bootstrap',
  next_page INTEGER NOT NULL DEFAULT 1,
  query_since TEXT,
  window_started_at TEXT,
  bootstrap_started_at TEXT,
  last_success_at TEXT,
  removed_since TEXT,
  removed_next_page INTEGER NOT NULL DEFAULT 1,
  last_removed_check_at TEXT,
  last_error TEXT,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO catalogue_sync_state (id, mode, next_page, bootstrap_started_at, updated_at)
VALUES (1, 'bootstrap', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'));

CREATE TABLE IF NOT EXISTS sync_locks (
  name TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  mode TEXT NOT NULL,
  triggered_by TEXT NOT NULL,
  pages_processed INTEGER NOT NULL DEFAULT 0,
  videos_added INTEGER NOT NULL DEFAULT 0,
  videos_updated INTEGER NOT NULL DEFAULT 0,
  videos_removed INTEGER NOT NULL DEFAULT 0,
  message TEXT,
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_sync_runs_started ON sync_runs(started_at DESC);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  ip_hash TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL
);
