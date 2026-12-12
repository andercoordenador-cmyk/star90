CREATE TABLE company_intelligence (
 workspace_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 classification TEXT CHECK (classification IN ('active','diagnosis','prospect','historical','anonymous','training')),
 segment TEXT NOT NULL DEFAULT '',
 profile TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(profile)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (workspace_id,company_id),
 FOREIGN KEY (workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);

CREATE TABLE company_sources (
 workspace_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK (kind IN ('meeting','document','diagnosis','decision','delivery','opportunity','note')),
 title TEXT NOT NULL,
 occurred_on TEXT NOT NULL,
 reference TEXT NOT NULL,
 authorization TEXT NOT NULL,
 ai_allowed INTEGER NOT NULL DEFAULT 0 CHECK (ai_allowed IN (0,1)),
 content TEXT NOT NULL,
 content_hash TEXT NOT NULL,
 filename TEXT,
 actor TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (workspace_id,company_id,id),
 UNIQUE (workspace_id,company_id,kind,occurred_on,reference,content_hash),
 FOREIGN KEY (workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);

CREATE TABLE company_assessments (
 workspace_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 pillar TEXT NOT NULL,
 source_id TEXT NOT NULL,
 checks TEXT NOT NULL CHECK (json_valid(checks)),
 score INTEGER CHECK (score BETWEEN 0 AND 100),
 justification TEXT NOT NULL,
 PRIMARY KEY (workspace_id,company_id,pillar),
 FOREIGN KEY (workspace_id,company_id,source_id) REFERENCES company_sources(workspace_id,company_id,id)
);

CREATE TABLE company_plans (
 workspace_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 id TEXT NOT NULL,
 starts_on TEXT NOT NULL,
 PRIMARY KEY (workspace_id,company_id,id),
 UNIQUE (workspace_id,company_id,starts_on),
 FOREIGN KEY (workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);

CREATE TABLE company_actions (
 workspace_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 plan_id TEXT NOT NULL,
 id TEXT NOT NULL,
 phase INTEGER NOT NULL CHECK (phase BETWEEN 1 AND 3),
 title TEXT NOT NULL,
 responsible TEXT,
 due_on TEXT NOT NULL,
 priority TEXT NOT NULL CHECK (priority IN ('low','normal','high')),
 metric TEXT NOT NULL,
 expected TEXT NOT NULL,
 status TEXT NOT NULL CHECK (status IN ('pending','doing','done')),
 evidence_id TEXT,
 CHECK (status <> 'done' OR evidence_id IS NOT NULL),
 PRIMARY KEY (workspace_id,company_id,id),
 FOREIGN KEY (workspace_id,company_id,plan_id) REFERENCES company_plans(workspace_id,company_id,id),
 FOREIGN KEY (workspace_id,company_id,evidence_id) REFERENCES company_sources(workspace_id,company_id,id)
);

CREATE TABLE company_metrics (
 workspace_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 name TEXT NOT NULL,
 unit TEXT NOT NULL,
 period TEXT NOT NULL,
 value REAL NOT NULL,
 source_id TEXT NOT NULL,
 PRIMARY KEY (workspace_id,company_id,name,unit,period),
 FOREIGN KEY (workspace_id,company_id,source_id) REFERENCES company_sources(workspace_id,company_id,id)
);

CREATE TABLE company_intelligence_history (
 id INTEGER PRIMARY KEY,
 workspace_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 actor TEXT NOT NULL,
 operation TEXT NOT NULL,
 detail TEXT NOT NULL CHECK (json_valid(detail)),
 at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);
CREATE INDEX company_intelligence_history_company ON company_intelligence_history(workspace_id,company_id,id DESC);

CREATE TABLE intelligence_library (
 workspace_id TEXT NOT NULL REFERENCES crm_workspaces(id),
 id TEXT NOT NULL,
 segment TEXT NOT NULL,
 kind TEXT NOT NULL,
 title TEXT NOT NULL,
 summary TEXT NOT NULL,
 evidence TEXT NOT NULL,
 authorization TEXT NOT NULL,
 actor TEXT NOT NULL,
 at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (workspace_id,id)
);
