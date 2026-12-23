CREATE TABLE studio_pieces (
 workspace_id TEXT NOT NULL, company_id TEXT NOT NULL, id TEXT NOT NULL,
 version INTEGER NOT NULL, source TEXT, parent TEXT, actor TEXT NOT NULL,
 created INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)),
 status TEXT NOT NULL DEFAULT 'review' CHECK(status IN ('review','approved','rejected')),
 reviewer TEXT, reviewed INTEGER,
 PRIMARY KEY(workspace_id,company_id,id),
 FOREIGN KEY(workspace_id,company_id,version) REFERENCES marketing_profiles(workspace_id,company_id,version),
 FOREIGN KEY(workspace_id,company_id,source) REFERENCES marketing_drafts(workspace_id,company_id,id),
 FOREIGN KEY(workspace_id,company_id,parent) REFERENCES studio_pieces(workspace_id,company_id,id)
);
CREATE INDEX studio_history ON studio_pieces(workspace_id,company_id,created);
CREATE UNIQUE INDEX studio_revision ON studio_pieces(workspace_id,company_id,parent);
