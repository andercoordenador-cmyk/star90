CREATE TABLE IF NOT EXISTS nps_responses (
 project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 respondent TEXT NOT NULL,
 score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 10),
 comment TEXT NOT NULL DEFAULT '' CHECK (length(comment) <= 2000),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(project, respondent)
);
