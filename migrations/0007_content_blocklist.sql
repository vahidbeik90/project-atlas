CREATE TABLE IF NOT EXISTS content_blocklist (
  entity_type TEXT NOT NULL CHECK(entity_type IN ('video','performer','studio')),
  entity_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  source_feedback_id TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY(entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS idx_content_blocklist_created_at ON content_blocklist(created_at);
