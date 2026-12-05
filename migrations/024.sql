CREATE TABLE support_itflow (
 request_id TEXT PRIMARY KEY REFERENCES support_requests(id) ON DELETE CASCADE,
 base_url TEXT NOT NULL,
 client_id INTEGER NOT NULL CHECK(client_id > 0),
 state TEXT NOT NULL CHECK(state IN ('queued','creating','linked','review')),
 ticket_id INTEGER CHECK(ticket_id > 0),
 reference TEXT,
 next_check INTEGER NOT NULL DEFAULT 0,
 checked_at INTEGER,
 check_failed INTEGER NOT NULL DEFAULT 0 CHECK(check_failed IN (0,1)),
 CHECK((state='linked') = (ticket_id IS NOT NULL)),
 UNIQUE(base_url,ticket_id)
);
CREATE INDEX support_itflow_poll ON support_itflow(base_url,state,next_check);
