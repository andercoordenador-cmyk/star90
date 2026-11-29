CREATE TABLE crm_scoped_users (
 email TEXT PRIMARY KEY REFERENCES users(email)
);
CREATE TABLE crm_sdr_settings (
 workspace_id TEXT PRIMARY KEY REFERENCES crm_workspaces(id),
 pipeline_id TEXT NOT NULL,
 data TEXT NOT NULL CHECK(json_valid(data)),
 version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(workspace_id,pipeline_id) REFERENCES crm_pipelines(workspace_id,id)
);
CREATE TABLE crm_sdr_channels (
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES crm_workspaces(id),
 platform TEXT NOT NULL CHECK(platform IN ('openwa','whatsapp','instagram')),
 external_id TEXT NOT NULL,
 business_id TEXT,
 label TEXT NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('demo','live')),
 secret TEXT,
 webhook_secret TEXT,
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 UNIQUE(platform,external_id),
 UNIQUE(workspace_id,id)
);
CREATE TABLE crm_sdr_state (
 workspace_id TEXT NOT NULL,
 lead_id TEXT NOT NULL,
 mode TEXT NOT NULL DEFAULT 'sdr' CHECK(mode IN ('sdr','human')),
 opted_out_at INTEGER,
 first_reply_at INTEGER,
 qualified_at INTEGER,
 booked_at INTEGER,
 summary TEXT,
 PRIMARY KEY(workspace_id,lead_id),
 FOREIGN KEY(workspace_id,lead_id) REFERENCES crm_lead_pipeline(workspace_id,lead_id)
);
CREATE TABLE crm_sdr_contacts (
 workspace_id TEXT NOT NULL,
 channel_id TEXT NOT NULL,
 external_id TEXT NOT NULL,
 lead_id TEXT NOT NULL,
 last_inbound_at INTEGER NOT NULL DEFAULT 0,
 template_consent_at INTEGER,
 PRIMARY KEY(workspace_id,channel_id,external_id),
 FOREIGN KEY(workspace_id,channel_id) REFERENCES crm_sdr_channels(workspace_id,id),
 FOREIGN KEY(workspace_id,lead_id) REFERENCES crm_sdr_state(workspace_id,lead_id)
);
CREATE INDEX crm_sdr_contact_lead ON crm_sdr_contacts(workspace_id,lead_id);
CREATE TABLE crm_sdr_messages (
 id INTEGER PRIMARY KEY,
 workspace_id TEXT NOT NULL,
 channel_id TEXT NOT NULL,
 contact_id TEXT NOT NULL,
 lead_id TEXT NOT NULL,
 provider_id TEXT,
 direction TEXT NOT NULL CHECK(direction IN ('in','out')),
 body TEXT NOT NULL,
 kind TEXT NOT NULL DEFAULT 'text',
 occurred_at INTEGER NOT NULL,
 actor TEXT,
 status TEXT NOT NULL DEFAULT 'received' CHECK(status IN ('received','sending','accepted','failed','uncertain')),
 UNIQUE(workspace_id,id),
 UNIQUE(workspace_id,lead_id,id),
 UNIQUE(channel_id,direction,provider_id),
 FOREIGN KEY(workspace_id,channel_id,contact_id) REFERENCES crm_sdr_contacts(workspace_id,channel_id,external_id),
 FOREIGN KEY(workspace_id,lead_id) REFERENCES crm_sdr_state(workspace_id,lead_id)
);
CREATE INDEX crm_sdr_message_lead ON crm_sdr_messages(workspace_id,lead_id,id DESC);
CREATE TABLE crm_sdr_answers (
 workspace_id TEXT NOT NULL,
 lead_id TEXT NOT NULL,
 field TEXT NOT NULL,
 value TEXT NOT NULL,
 message_id INTEGER NOT NULL,
 PRIMARY KEY(workspace_id,lead_id,field),
 FOREIGN KEY(workspace_id,lead_id) REFERENCES crm_sdr_state(workspace_id,lead_id),
 FOREIGN KEY(workspace_id,lead_id,message_id) REFERENCES crm_sdr_messages(workspace_id,lead_id,id)
);
CREATE TABLE crm_sdr_tasks (
 id INTEGER PRIMARY KEY,
 workspace_id TEXT NOT NULL,
 lead_id TEXT NOT NULL,
 dedup_key TEXT NOT NULL,
 title TEXT NOT NULL,
 due_at INTEGER NOT NULL,
 completed_at INTEGER,
 UNIQUE(workspace_id,lead_id,dedup_key),
 FOREIGN KEY(workspace_id,lead_id) REFERENCES crm_sdr_state(workspace_id,lead_id)
);
CREATE TABLE crm_sdr_queue (
 message_id INTEGER PRIMARY KEY,
 workspace_id TEXT NOT NULL,
 lead_id TEXT NOT NULL,
 version INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','working','done','review')),
 claimed_at INTEGER,
 FOREIGN KEY(workspace_id,lead_id,message_id) REFERENCES crm_sdr_messages(workspace_id,lead_id,id)
);
CREATE INDEX crm_sdr_queue_state ON crm_sdr_queue(state,message_id);
CREATE TABLE crm_sdr_usage (
 workspace_id TEXT NOT NULL REFERENCES crm_workspaces(id),
 day TEXT NOT NULL,
 metric TEXT NOT NULL,
 units INTEGER NOT NULL CHECK(units>=0),
 PRIMARY KEY(workspace_id,day,metric)
);
ALTER TABLE crm_sdr_messages ADD COLUMN request_key TEXT;
CREATE UNIQUE INDEX crm_sdr_manual_request ON crm_sdr_messages(workspace_id,lead_id,request_key)
 WHERE request_key IS NOT NULL;
CREATE TABLE crm_sdr_identity_links (
 workspace_id TEXT NOT NULL,
 lead_a TEXT NOT NULL,
 lead_b TEXT NOT NULL,
 note TEXT NOT NULL,
 actor TEXT NOT NULL,
 confirmed_at INTEGER NOT NULL,
 CHECK(lead_a<lead_b),
 PRIMARY KEY(workspace_id,lead_a,lead_b),
 FOREIGN KEY(workspace_id,lead_a) REFERENCES crm_sdr_state(workspace_id,lead_id),
 FOREIGN KEY(workspace_id,lead_b) REFERENCES crm_sdr_state(workspace_id,lead_id)
);
