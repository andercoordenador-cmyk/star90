CREATE INDEX IF NOT EXISTS history_project_activity ON history(project, at DESC);
CREATE INDEX IF NOT EXISTS history_record_lookup ON history(project, kind, key, id DESC);
CREATE INDEX IF NOT EXISTS users_project ON users(project);
CREATE INDEX IF NOT EXISTS bills_project ON bills(project);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE INDEX IF NOT EXISTS tokens_expiry ON tokens(expires);
