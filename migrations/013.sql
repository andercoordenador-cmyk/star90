CREATE TABLE IF NOT EXISTS sales_chat_events (
 day TEXT NOT NULL,
 event TEXT NOT NULL,
 count INTEGER NOT NULL,
 PRIMARY KEY (day,event)
);
