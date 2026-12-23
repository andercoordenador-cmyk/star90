CREATE TABLE performance_settings (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, account TEXT NOT NULL, actor TEXT NOT NULL,
 enabled INTEGER NOT NULL, updated INTEGER NOT NULL,
 PRIMARY KEY(workspace_id,company_id),
 FOREIGN KEY(workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);
CREATE TABLE performance_windows (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, post TEXT NOT NULL, hours INTEGER NOT NULL,
 due INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, retry INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'pending', lease TEXT, measured INTEGER, metrics TEXT,
 PRIMARY KEY(workspace_id,company_id,post,hours),
 FOREIGN KEY(workspace_id,company_id,post) REFERENCES ig_posts(workspace_id,company_id,id)
);
CREATE INDEX performance_pending ON performance_windows(state,retry,due);
CREATE TABLE performance_readings (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, post TEXT NOT NULL, id TEXT NOT NULL,
 actor TEXT NOT NULL, measured INTEGER NOT NULL, hours INTEGER, metrics TEXT NOT NULL,
 PRIMARY KEY(workspace_id,company_id,id),
 FOREIGN KEY(workspace_id,company_id,post) REFERENCES ig_posts(workspace_id,company_id,id)
);
CREATE TABLE performance_events (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, id TEXT NOT NULL, parent TEXT,
 kind TEXT NOT NULL, actor TEXT NOT NULL, created INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)),
 PRIMARY KEY(workspace_id,company_id,id),
 UNIQUE(workspace_id,company_id,parent),
 FOREIGN KEY(workspace_id,company_id) REFERENCES crm_companies(workspace_id,id),
 FOREIGN KEY(workspace_id,company_id,parent) REFERENCES performance_events(workspace_id,company_id,id)
);
CREATE INDEX performance_history ON performance_events(workspace_id,company_id,created);
INSERT INTO performance_windows(workspace_id,company_id,post,hours,due,state)
 SELECT p.workspace_id,p.company_id,p.id,h.hours,p.published+h.hours*3600000,
 CASE WHEN p.published+(h.hours+2)*3600000<=unixepoch()*1000 THEN 'missed' ELSE 'pending' END
 FROM ig_posts p CROSS JOIN (SELECT 24 hours UNION ALL SELECT 72 UNION ALL SELECT 168 UNION ALL SELECT 720) h
 WHERE p.status='published' AND p.published IS NOT NULL AND p.media IS NOT NULL;
