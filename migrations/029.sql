CREATE TABLE client_preparation (
 project TEXT NOT NULL REFERENCES projects(id),
 kind TEXT NOT NULL CHECK (kind IN ('diagnostic','onboarding')),
 data TEXT NOT NULL CHECK (json_valid(data)),
 version INTEGER NOT NULL CHECK (version>=1),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (project,kind)
);
