CREATE TABLE portfolio_contacts (
 id TEXT PRIMARY KEY,
 project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 role TEXT NOT NULL,
 email TEXT NOT NULL DEFAULT '',
 birthday TEXT NOT NULL DEFAULT ''
);
CREATE INDEX portfolio_contacts_project ON portfolio_contacts(project);
