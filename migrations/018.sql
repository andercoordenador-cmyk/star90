CREATE TABLE crm_lead_pipeline (
 workspace_id TEXT NOT NULL,
 lead_id TEXT NOT NULL UNIQUE REFERENCES leads(id),
 pipeline_id TEXT NOT NULL,
 stage_id TEXT NOT NULL,
 owner_email TEXT,
 estimated_cents INTEGER CHECK (estimated_cents>=0),
 final_cents INTEGER CHECK (final_cents>=0),
 interest TEXT,
 whatsapp TEXT,
 next_action TEXT,
 follow_up_on TEXT,
 last_contact_at TEXT,
 proposal_at TEXT,
 proposal_replied_at TEXT,
 loss_reason TEXT,
 closed_on TEXT,
 notes TEXT,
 stage_since TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY (workspace_id,lead_id),
 FOREIGN KEY (workspace_id,pipeline_id,stage_id) REFERENCES crm_pipeline_stages(workspace_id,pipeline_id,id),
 FOREIGN KEY (workspace_id,owner_email) REFERENCES crm_memberships(workspace_id,user_email)
);
CREATE INDEX crm_lead_stage ON crm_lead_pipeline(workspace_id,pipeline_id,stage_id);
CREATE TABLE crm_lead_events (
 id INTEGER PRIMARY KEY,
 workspace_id TEXT NOT NULL,
 lead_id TEXT NOT NULL,
 actor_email TEXT NOT NULL,
 kind TEXT NOT NULL CHECK (kind IN ('stage','contact','edited','inbox')),
 occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 data TEXT NOT NULL CHECK (json_valid(data)),
 FOREIGN KEY (workspace_id,lead_id) REFERENCES crm_lead_pipeline(workspace_id,lead_id)
);
CREATE INDEX crm_lead_timeline ON crm_lead_events(workspace_id,lead_id,id DESC);
CREATE TABLE crm_pipeline_lead_limits (
 workspace_id TEXT NOT NULL,
 pipeline_id TEXT NOT NULL,
 first_hours INTEGER NOT NULL CHECK(first_hours BETWEEN 1 AND 720),
 proposal_hours INTEGER NOT NULL CHECK(proposal_hours BETWEEN 1 AND 720),
 idle_hours INTEGER NOT NULL CHECK(idle_hours BETWEEN 1 AND 2160),
 proposal_stage TEXT,
 PRIMARY KEY (workspace_id,pipeline_id),
 FOREIGN KEY (workspace_id,pipeline_id) REFERENCES crm_pipelines(workspace_id,id),
 FOREIGN KEY (workspace_id,pipeline_id,proposal_stage) REFERENCES crm_pipeline_stages(workspace_id,pipeline_id,id)
);
CREATE TABLE crm_lead_stage_requirements (
 workspace_id TEXT NOT NULL,
 pipeline_id TEXT NOT NULL,
 stage_id TEXT NOT NULL,
 field TEXT NOT NULL CHECK(field IN ('owner_email','next_action','follow_up_on','interest','estimated_cents')),
 PRIMARY KEY (workspace_id,pipeline_id,stage_id,field),
 FOREIGN KEY (workspace_id,pipeline_id,stage_id) REFERENCES crm_pipeline_stages(workspace_id,pipeline_id,id)
);
