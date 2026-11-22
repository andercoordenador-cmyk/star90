ALTER TABLE projects ADD COLUMN ai_limit INTEGER CHECK(ai_limit >= 0);
CREATE TABLE IF NOT EXISTS deliveries(job TEXT REFERENCES jobs(id),recipient TEXT,PRIMARY KEY(job,recipient));
