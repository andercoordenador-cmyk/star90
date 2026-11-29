CREATE TABLE crm_workspaces (
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL,
 timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
 active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);

CREATE TABLE crm_memberships (
 workspace_id TEXT NOT NULL REFERENCES crm_workspaces(id),
 user_email TEXT NOT NULL REFERENCES users(email),
 role TEXT NOT NULL CHECK (role IN ('owner','admin','sales','reader')),
 active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
 PRIMARY KEY (workspace_id,user_email)
);
CREATE INDEX crm_memberships_user ON crm_memberships(user_email,active);

CREATE TABLE crm_companies (
 workspace_id TEXT NOT NULL REFERENCES crm_workspaces(id),
 id TEXT NOT NULL,
 project_id TEXT UNIQUE REFERENCES projects(id) ON DELETE SET NULL,
 name TEXT NOT NULL,
 legal_name TEXT,
 cnpj TEXT CHECK (cnpj IS NULL OR (length(cnpj)=14 AND cnpj NOT GLOB '*[^A-Z0-9]*' AND cnpj GLOB '*[0-9][0-9]')),
 owner_email TEXT,
 archived_at TEXT,
 PRIMARY KEY (workspace_id,id),
 UNIQUE (workspace_id,cnpj),
 FOREIGN KEY (workspace_id,owner_email) REFERENCES crm_memberships(workspace_id,user_email)
);

CREATE TABLE crm_contacts (
 workspace_id TEXT NOT NULL REFERENCES crm_workspaces(id),
 id TEXT NOT NULL,
 name TEXT NOT NULL,
 email TEXT,
 phone TEXT,
 archived_at TEXT,
 PRIMARY KEY (workspace_id,id)
);

CREATE TABLE crm_company_contacts (
 workspace_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 contact_id TEXT NOT NULL,
 job_title TEXT,
 is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
 ended_at TEXT,
 PRIMARY KEY (workspace_id,company_id,contact_id),
 FOREIGN KEY (workspace_id,company_id) REFERENCES crm_companies(workspace_id,id),
 FOREIGN KEY (workspace_id,contact_id) REFERENCES crm_contacts(workspace_id,id)
);
CREATE UNIQUE INDEX crm_company_primary_contact ON crm_company_contacts(workspace_id,company_id)
 WHERE is_primary=1 AND ended_at IS NULL;

CREATE TABLE crm_pipelines (
 workspace_id TEXT NOT NULL REFERENCES crm_workspaces(id),
 id TEXT NOT NULL,
 name TEXT NOT NULL,
 archived_at TEXT,
 PRIMARY KEY (workspace_id,id)
);

CREATE TABLE crm_pipeline_stages (
 workspace_id TEXT NOT NULL,
 pipeline_id TEXT NOT NULL,
 id TEXT NOT NULL,
 name TEXT NOT NULL,
 position INTEGER NOT NULL CHECK (position>=0),
 kind TEXT NOT NULL CHECK (kind IN ('open','won','lost')),
 archived_at TEXT,
 PRIMARY KEY (workspace_id,pipeline_id,id),
 FOREIGN KEY (workspace_id,pipeline_id) REFERENCES crm_pipelines(workspace_id,id)
);
CREATE UNIQUE INDEX crm_active_stage_position ON crm_pipeline_stages(workspace_id,pipeline_id,position)
 WHERE archived_at IS NULL;

CREATE TABLE crm_opportunities (
 workspace_id TEXT NOT NULL,
 id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 pipeline_id TEXT NOT NULL,
 stage_id TEXT NOT NULL,
 owner_email TEXT,
 title TEXT NOT NULL,
 estimated_cents INTEGER CHECK (estimated_cents>=0),
 final_cents INTEGER CHECK (final_cents>=0),
 currency TEXT NOT NULL DEFAULT 'BRL' CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
 expected_close_on TEXT,
 closed_at TEXT,
 loss_reason TEXT,
 archived_at TEXT,
 PRIMARY KEY (workspace_id,id),
 UNIQUE (workspace_id,company_id,id),
 FOREIGN KEY (workspace_id,company_id) REFERENCES crm_companies(workspace_id,id),
 FOREIGN KEY (workspace_id,pipeline_id,stage_id) REFERENCES crm_pipeline_stages(workspace_id,pipeline_id,id),
 FOREIGN KEY (workspace_id,owner_email) REFERENCES crm_memberships(workspace_id,user_email)
);

CREATE TABLE crm_opportunity_contacts (
 workspace_id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 opportunity_id TEXT NOT NULL,
 contact_id TEXT NOT NULL,
 role TEXT,
 PRIMARY KEY (workspace_id,opportunity_id,contact_id),
 FOREIGN KEY (workspace_id,company_id,opportunity_id) REFERENCES crm_opportunities(workspace_id,company_id,id),
 FOREIGN KEY (workspace_id,company_id,contact_id) REFERENCES crm_company_contacts(workspace_id,company_id,contact_id)
);

CREATE TABLE crm_tasks (
 workspace_id TEXT NOT NULL,
 id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 opportunity_id TEXT,
 assignee_email TEXT,
 title TEXT NOT NULL,
 due_at TEXT,
 status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','done','cancelled')),
 completed_at TEXT,
 CHECK ((status='done')=(completed_at IS NOT NULL)),
 PRIMARY KEY (workspace_id,id),
 UNIQUE (workspace_id,company_id,id),
 FOREIGN KEY (workspace_id,company_id) REFERENCES crm_companies(workspace_id,id),
 FOREIGN KEY (workspace_id,company_id,opportunity_id) REFERENCES crm_opportunities(workspace_id,company_id,id),
 FOREIGN KEY (workspace_id,assignee_email) REFERENCES crm_memberships(workspace_id,user_email)
);

CREATE TABLE crm_activities (
 workspace_id TEXT NOT NULL,
 id TEXT NOT NULL,
 company_id TEXT NOT NULL,
 opportunity_id TEXT,
 contact_id TEXT,
 task_id TEXT,
 author_email TEXT,
 kind TEXT NOT NULL CHECK (kind IN ('call','meeting','note','stage_changed','task_completed','correction')),
 occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 body TEXT,
 PRIMARY KEY (workspace_id,id),
 FOREIGN KEY (workspace_id,company_id) REFERENCES crm_companies(workspace_id,id),
 FOREIGN KEY (workspace_id,company_id,opportunity_id) REFERENCES crm_opportunities(workspace_id,company_id,id),
 FOREIGN KEY (workspace_id,company_id,contact_id) REFERENCES crm_company_contacts(workspace_id,company_id,contact_id),
 FOREIGN KEY (workspace_id,company_id,task_id) REFERENCES crm_tasks(workspace_id,company_id,id),
 FOREIGN KEY (workspace_id,author_email) REFERENCES crm_memberships(workspace_id,user_email)
);
CREATE INDEX crm_activities_timeline ON crm_activities(workspace_id,company_id,occurred_at DESC);
