CREATE TABLE IF NOT EXISTS support_requests (
 id TEXT PRIMARY KEY,
 project TEXT NOT NULL REFERENCES projects(id),
 email TEXT NOT NULL,
 subject TEXT NOT NULL,
 description TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','handling','done')),
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS support_requests_project_created ON support_requests(project,created DESC);
