ALTER TABLE outbound_prospects ADD COLUMN followup_day TEXT;
ALTER TABLE outbound_prospects ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;

CREATE TABLE outbound_approvals (
 id INTEGER PRIMARY KEY,
 prospect_id TEXT NOT NULL REFERENCES outbound_prospects(id),
 day TEXT NOT NULL,
 revision INTEGER NOT NULL,
 UNIQUE(prospect_id,revision)
);
INSERT INTO outbound_approvals(prospect_id, day, revision)
 SELECT id, approved_day, revision FROM outbound_prospects WHERE approved_day IS NOT NULL;
CREATE INDEX outbound_approvals_by_day ON outbound_approvals(day);

CREATE TABLE outbound_contacts (
 id TEXT PRIMARY KEY,
 prospect_id TEXT NOT NULL REFERENCES outbound_prospects(id),
 day TEXT NOT NULL,
 channel TEXT NOT NULL CHECK(channel IN ('email','whatsapp','telefone','formulario','outro')),
 outcome TEXT NOT NULL CHECK(outcome IN ('sem_resposta','respondeu','diagnostico','sem_interesse')),
 actor TEXT NOT NULL,
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX outbound_contacts_by_prospect ON outbound_contacts(prospect_id,day DESC);
CREATE INDEX outbound_contacts_by_day ON outbound_contacts(day);
CREATE INDEX outbound_followups ON outbound_prospects(followup_day) WHERE opted_out=0 AND followup_day IS NOT NULL;
