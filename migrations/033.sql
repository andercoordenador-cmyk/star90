CREATE TABLE ig_auth_requests (
 state_hash TEXT PRIMARY KEY, session_hash TEXT NOT NULL, actor TEXT NOT NULL,
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, expected TEXT NOT NULL,
 scopes TEXT NOT NULL, expires INTEGER NOT NULL,
 FOREIGN KEY(workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);
CREATE TABLE ig_accounts (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, account TEXT NOT NULL UNIQUE,
 username TEXT NOT NULL, kind TEXT NOT NULL, scopes TEXT NOT NULL, credential TEXT NOT NULL,
 issued INTEGER NOT NULL, expires INTEGER NOT NULL, revision TEXT NOT NULL,
 PRIMARY KEY(workspace_id,company_id),
 FOREIGN KEY(workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);
CREATE TABLE ig_events (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, actor TEXT NOT NULL,
 at INTEGER NOT NULL, action TEXT NOT NULL, account TEXT, job TEXT
);
CREATE INDEX ig_events_brand ON ig_events(workspace_id,company_id,at);
CREATE TABLE ig_posts (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, id TEXT NOT NULL,
 piece TEXT NOT NULL, account TEXT NOT NULL, format TEXT NOT NULL,
 actor TEXT NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0, container TEXT, children TEXT, media TEXT, checked INTEGER, published INTEGER,
 metrics TEXT, measured INTEGER, ai INTEGER NOT NULL, reason TEXT,
 PRIMARY KEY(workspace_id,company_id,id),
 FOREIGN KEY(workspace_id,company_id,piece) REFERENCES studio_pieces(workspace_id,company_id,id)
);
CREATE UNIQUE INDEX ig_once ON ig_posts(workspace_id,company_id,account,piece,format)
 WHERE status NOT IN ('failed','cancelled');
CREATE INDEX ig_recent ON ig_posts(workspace_id,company_id,created);
