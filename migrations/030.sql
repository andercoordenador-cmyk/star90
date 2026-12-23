CREATE TABLE marketing_profiles (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, version INTEGER NOT NULL,
 data TEXT NOT NULL CHECK(json_valid(data)), actor TEXT NOT NULL, created INTEGER NOT NULL,
 PRIMARY KEY(workspace_id,company_id,version),
 FOREIGN KEY(workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);
CREATE TABLE marketing_drafts (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, version INTEGER NOT NULL,
 id TEXT NOT NULL, actor TEXT NOT NULL, created INTEGER NOT NULL, objective TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('running','error','blocked','review','approved','rejected')),
 result TEXT, usage TEXT, reviewer TEXT, reviewed INTEGER, note TEXT,
 PRIMARY KEY(workspace_id,company_id,id),
 FOREIGN KEY(workspace_id,company_id,version) REFERENCES marketing_profiles(workspace_id,company_id,version)
);
CREATE INDEX marketing_recent ON marketing_drafts(workspace_id,company_id,created);
