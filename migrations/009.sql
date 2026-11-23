CREATE TABLE IF NOT EXISTS recognition_submissions (
 id TEXT PRIMARY KEY,
 project TEXT NOT NULL REFERENCES projects(id),
 email TEXT NOT NULL,
 result TEXT,
 contact_allowed INTEGER NOT NULL CHECK(contact_allowed IN (0,1)),
 completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(result IS NOT NULL OR contact_allowed=1)
);
CREATE INDEX IF NOT EXISTS recognition_submissions_project ON recognition_submissions(project,completed_at DESC);
