CREATE TABLE IF NOT EXISTS outbound_prospects (
 id TEXT PRIMARY KEY,
 domain TEXT NOT NULL UNIQUE,
 company_key TEXT NOT NULL,
 data TEXT NOT NULL,
 day TEXT NOT NULL,
 approved_day TEXT,
 opted_out INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS outbound_prospects_day ON outbound_prospects(day);
CREATE INDEX IF NOT EXISTS outbound_prospects_approved_day ON outbound_prospects(approved_day);
