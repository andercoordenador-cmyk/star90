CREATE TABLE radar_settings (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL,
 actor TEXT NOT NULL, config TEXT NOT NULL CHECK(json_valid(config)),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), revision TEXT NOT NULL,
 PRIMARY KEY(workspace_id,company_id),
 FOREIGN KEY(workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);
CREATE TABLE radar_runs (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, day TEXT NOT NULL,
 version INTEGER NOT NULL, started INTEGER NOT NULL, token TEXT NOT NULL,
 status TEXT NOT NULL, attempts INTEGER NOT NULL, report TEXT,
 PRIMARY KEY(workspace_id,company_id,day),
 FOREIGN KEY(workspace_id,company_id,version) REFERENCES marketing_profiles(workspace_id,company_id,version)
);
