CREATE TABLE outbound_cadences (
 prospect_id TEXT PRIMARY KEY REFERENCES outbound_prospects(id),
 workspace_id TEXT NOT NULL REFERENCES crm_workspaces(id),
 mode TEXT NOT NULL CHECK(mode IN ('email','manual')),
 status TEXT NOT NULL CHECK(status IN ('pending','active','paused','replied','completed','ended')),
 recipient TEXT NOT NULL,
 channel TEXT NOT NULL,
 sender TEXT,
 reply_domain TEXT,
 consent TEXT,
 actor TEXT NOT NULL,
 first_days INTEGER NOT NULL,
 second_days INTEGER NOT NULL,
 local_hour INTEGER NOT NULL,
 next_step INTEGER NOT NULL DEFAULT 0,
 first_at INTEGER,
 next_at INTEGER,
 reason TEXT,
 created_at INTEGER NOT NULL
);
CREATE INDEX outbound_cadences_due ON outbound_cadences(mode,status,next_at);
CREATE INDEX outbound_cadences_recipient ON outbound_cadences(workspace_id,recipient);
CREATE TABLE outbound_cadence_messages (
 id TEXT PRIMARY KEY,
 prospect_id TEXT NOT NULL REFERENCES outbound_cadences(prospect_id),
 step INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('queued','sending','accepted','uncertain','sent','failed','cancelled')),
 subject TEXT NOT NULL,
 body TEXT NOT NULL,
 provider_id TEXT UNIQUE,
 reply_address TEXT UNIQUE,
 changed_at INTEGER NOT NULL,
 check_at INTEGER NOT NULL DEFAULT 0,
 error TEXT,
 UNIQUE(prospect_id,step)
);
CREATE INDEX outbound_cadence_messages_check ON outbound_cadence_messages(status,check_at);
CREATE TABLE outbound_cadence_events (
 id INTEGER PRIMARY KEY,
 prospect_id TEXT NOT NULL REFERENCES outbound_prospects(id),
 kind TEXT NOT NULL,
 note TEXT NOT NULL,
 occurred_at INTEGER NOT NULL,
 inbound_id TEXT UNIQUE
);
CREATE INDEX outbound_cadence_history ON outbound_cadence_events(prospect_id,id DESC);
CREATE TABLE outbound_cadence_blocks (
 workspace_id TEXT NOT NULL REFERENCES crm_workspaces(id),
 recipient TEXT NOT NULL,
 reason TEXT NOT NULL,
 blocked_at INTEGER NOT NULL,
 PRIMARY KEY (workspace_id,recipient)
);
CREATE TABLE outbound_receiving_monitor (
 channel_key TEXT PRIMARY KEY,
 cursor_at INTEGER NOT NULL,
 scanned_at INTEGER,
 probe TEXT,
 probe_at INTEGER,
 verified_at INTEGER,
 last_error TEXT,
 probe_error TEXT
);
