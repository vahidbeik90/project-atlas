CREATE TABLE IF NOT EXISTS listing_feedback (
  id TEXT PRIMARY KEY,
  video_id TEXT,
  listing_url TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  feedback_type TEXT NOT NULL CHECK (feedback_type IN ('vote','correction','safety','privacy','advertiser')),
  vote TEXT,
  reason TEXT,
  details TEXT NOT NULL DEFAULT '',
  reporter_name TEXT,
  reporter_email TEXT,
  country_code TEXT NOT NULL DEFAULT 'XX',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','resolved','rejected')),
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listing_feedback_status_created ON listing_feedback(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listing_feedback_video_created ON listing_feedback(video_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listing_feedback_type_created ON listing_feedback(feedback_type, created_at DESC);

CREATE TABLE IF NOT EXISTS feedback_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  submissions INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL
);
