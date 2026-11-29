ALTER TABLE crm_sdr_channels ADD COLUMN connection_state TEXT
 CHECK(connection_state IN ('connected','disconnected','unavailable'));
ALTER TABLE crm_sdr_channels ADD COLUMN checked_at INTEGER;
CREATE INDEX crm_sdr_channel_activity ON crm_sdr_messages(workspace_id,channel_id,direction,occurred_at DESC);
