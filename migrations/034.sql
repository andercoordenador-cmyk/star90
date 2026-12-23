CREATE TABLE editorial_policy (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, actor TEXT NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('manual','semi','auto')),
 paused INTEGER NOT NULL DEFAULT 0, daily INTEGER NOT NULL CHECK(daily BETWEEN 1 AND 10),
 gap INTEGER NOT NULL CHECK(gap BETWEEN 15 AND 1440), preferred TEXT NOT NULL,
 renew INTEGER NOT NULL DEFAULT 0, last_refresh INTEGER, updated INTEGER NOT NULL,
 PRIMARY KEY(workspace_id,company_id),
 FOREIGN KEY(workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);
CREATE TABLE editorial_jobs (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, id TEXT PRIMARY KEY, actor TEXT NOT NULL,
 piece TEXT NOT NULL, format TEXT NOT NULL, ai INTEGER NOT NULL, sensitive INTEGER NOT NULL,
 account TEXT, username TEXT, mode TEXT NOT NULL, due INTEGER NOT NULL, zone TEXT NOT NULL,
 state TEXT NOT NULL, reviewer TEXT, reviewed INTEGER, created INTEGER NOT NULL, updated INTEGER NOT NULL,
 lease TEXT, lease_until INTEGER, note TEXT,
 FOREIGN KEY(workspace_id,company_id,piece) REFERENCES studio_pieces(workspace_id,company_id,id)
);
CREATE INDEX editorial_due ON editorial_jobs(state,due,lease_until);
CREATE UNIQUE INDEX editorial_unique ON editorial_jobs(workspace_id,company_id,piece,format)
 WHERE state IN ('manual','pending','queued','working','uncertain');
CREATE TABLE ig_asset_keys (
 digest TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, post TEXT NOT NULL,
 actor TEXT NOT NULL, expires INTEGER NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL,
 FOREIGN KEY(workspace_id,company_id,post) REFERENCES ig_posts(workspace_id,company_id,id)
);
CREATE INDEX ig_asset_ttl ON ig_asset_keys(expires);
CREATE TABLE ig_asset_chunks (
 digest TEXT NOT NULL REFERENCES ig_asset_keys(digest) ON DELETE CASCADE,
 seq INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(digest,seq)
);
CREATE TABLE editorial_switch (
 id INTEGER PRIMARY KEY CHECK(id=1), paused INTEGER NOT NULL, actor TEXT NOT NULL, updated INTEGER NOT NULL
);
CREATE TABLE editorial_drafts (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, day TEXT NOT NULL, draft_id TEXT NOT NULL,
 PRIMARY KEY(workspace_id,company_id,day),
 FOREIGN KEY(workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);
ALTER TABLE editorial_policy ADD COLUMN draft_version INTEGER;
