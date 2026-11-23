CREATE TABLE IF NOT EXISTS documents (
 id TEXT PRIMARY KEY,
 project TEXT NOT NULL REFERENCES projects(id),
 category TEXT NOT NULL,
 title TEXT NOT NULL,
 filename TEXT,
 note TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','adjustment')),
 review_note TEXT NOT NULL DEFAULT '',
 uploaded_by TEXT NOT NULL,
 reviewed_by TEXT,
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS documents_project_created ON documents(project,created DESC);
CREATE TABLE IF NOT EXISTS document_chunks (
 document TEXT NOT NULL REFERENCES documents(id),
 position INTEGER NOT NULL,
 content BLOB NOT NULL,
 PRIMARY KEY(document,position)
);
