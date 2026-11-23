CREATE TABLE IF NOT EXISTS disc_profiles (
 project TEXT PRIMARY KEY REFERENCES projects(id),
 email TEXT NOT NULL,
 name TEXT NOT NULL,
 first_style TEXT NOT NULL CHECK(first_style IN ('D','I','S','C')),
 second_style TEXT NOT NULL CHECK(second_style IN ('D','I','S','C')),
 CHECK(first_style <> second_style)
);
