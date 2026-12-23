CREATE TABLE marketing_campaigns (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, id TEXT NOT NULL UNIQUE,
 piece TEXT NOT NULL, pipeline_id TEXT NOT NULL, actor TEXT NOT NULL,
 title TEXT NOT NULL, source TEXT NOT NULL, medium TEXT NOT NULL, privacy TEXT NOT NULL,
 spend INTEGER CHECK(spend>=0), created INTEGER NOT NULL, stopped INTEGER, stopped_by TEXT,
 PRIMARY KEY(workspace_id,company_id,id),
 FOREIGN KEY(workspace_id,company_id,piece) REFERENCES studio_pieces(workspace_id,company_id,id),
 FOREIGN KEY(workspace_id,pipeline_id) REFERENCES crm_pipelines(workspace_id,id)
);
CREATE TABLE marketing_attribution (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, campaign TEXT NOT NULL,
 lead_id TEXT NOT NULL UNIQUE, identity_key TEXT NOT NULL, accepted INTEGER NOT NULL,
 PRIMARY KEY(workspace_id,company_id,identity_key),
 FOREIGN KEY(workspace_id,company_id,campaign) REFERENCES marketing_campaigns(workspace_id,company_id,id),
 FOREIGN KEY(workspace_id,lead_id) REFERENCES crm_lead_pipeline(workspace_id,lead_id)
);
CREATE INDEX marketing_cohort ON marketing_attribution(workspace_id,company_id,campaign);
