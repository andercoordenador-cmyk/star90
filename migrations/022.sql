CREATE TABLE agency_catalog (
 id TEXT NOT NULL,
 revision TEXT NOT NULL,
 department TEXT NOT NULL,
 name TEXT NOT NULL,
 data TEXT NOT NULL,
 PRIMARY KEY (id, revision)
);
CREATE TABLE agency_workspace_agents (
 workspace_id TEXT NOT NULL REFERENCES crm_workspaces(id),
 agent_id TEXT NOT NULL,
 revision TEXT NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 instructions TEXT NOT NULL DEFAULT '',
 PRIMARY KEY (workspace_id, agent_id),
 FOREIGN KEY (agent_id, revision) REFERENCES agency_catalog(id, revision)
);
CREATE TABLE agency_tasks (
 workspace_id TEXT NOT NULL,
 id TEXT NOT NULL,
 agent_id TEXT NOT NULL,
 revision TEXT NOT NULL,
 actor TEXT NOT NULL,
 prompt TEXT NOT NULL,
 instructions TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('queued','running','review','done','rejected','error','cancelled')),
 result TEXT,
 model TEXT,
 input_tokens INTEGER,
 output_tokens INTEGER,
 attempts INTEGER NOT NULL DEFAULT 0,
 lease_until INTEGER,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 reviewed_by TEXT,
 PRIMARY KEY (workspace_id, id),
 FOREIGN KEY (workspace_id, agent_id) REFERENCES agency_workspace_agents(workspace_id, agent_id),
 FOREIGN KEY (agent_id, revision) REFERENCES agency_catalog(id, revision)
);
CREATE INDEX agency_tasks_queue ON agency_tasks(status,created_at);
CREATE INDEX agency_tasks_workspace ON agency_tasks(workspace_id,created_at);
