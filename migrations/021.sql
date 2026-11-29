CREATE TABLE agenda_absences (
 id TEXT PRIMARY KEY,
 email TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
 starts_at TEXT NOT NULL,
 ends_at TEXT NOT NULL,
 CHECK (starts_at < ends_at)
);
CREATE INDEX agenda_absences_owner_period ON agenda_absences(email, starts_at, ends_at);
