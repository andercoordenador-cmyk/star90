CREATE TABLE am_sales (
 id TEXT PRIMARY KEY,
 company TEXT NOT NULL,
 company_key TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('diagnostic','contract','completion')),
 day TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>=0),
 recurring INTEGER NOT NULL CHECK(recurring IN (0,1)),
 cancelled INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX am_sales_unique ON am_sales(company_key,kind,day) WHERE cancelled=0;
CREATE INDEX am_sales_period ON am_sales(day,cancelled);
