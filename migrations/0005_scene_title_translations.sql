CREATE TABLE IF NOT EXISTS scene_title_translations (
  scene_id TEXT NOT NULL,
  language_code TEXT NOT NULL,
  source_hash TEXT NOT NULL,
  translated_title TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (scene_id, language_code, source_hash)
);
CREATE INDEX IF NOT EXISTS idx_scene_title_translations_language
  ON scene_title_translations(language_code, created_at DESC);
