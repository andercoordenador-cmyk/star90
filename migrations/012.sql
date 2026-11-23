CREATE TABLE IF NOT EXISTS commercial_plans (
 day TEXT NOT NULL,
 mode TEXT NOT NULL,
 attempts INTEGER NOT NULL,
 next_attempt INTEGER NOT NULL,
 answer TEXT,
 PRIMARY KEY (day, mode)
);
