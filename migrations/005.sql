CREATE TABLE IF NOT EXISTS video_guest_links (
 project TEXT PRIMARY KEY REFERENCES projects(id),
 nonce TEXT NOT NULL UNIQUE,
 room TEXT NOT NULL,
 expires INTEGER NOT NULL
);
