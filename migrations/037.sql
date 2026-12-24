CREATE TABLE star_plan_reviews (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, digest TEXT NOT NULL,
 actor TEXT NOT NULL, reviewed INTEGER NOT NULL,
 PRIMARY KEY(workspace_id,company_id,digest),
 FOREIGN KEY(workspace_id,company_id) REFERENCES crm_companies(workspace_id,id)
);
