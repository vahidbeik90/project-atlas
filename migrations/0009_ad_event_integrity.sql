ALTER TABLE ad_events ADD COLUMN token_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_ad_events_token_type ON ad_events(token_id,event_type) WHERE token_id IS NOT NULL;
