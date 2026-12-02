-- Pictures an AI agent copied in with upload_picture (docs/AGENTS.md), by
-- the key the agent sent, so a call sent again after a dropped connection
-- answers with the same picture instead of keeping a second copy. Rows go
-- with the site, and a row whose picture was swept is ignored.
CREATE TABLE agent_uploads (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  request_key TEXT NOT NULL CHECK (length(request_key) BETWEEN 1 AND 100),
  file_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (site_id, request_key)
);
