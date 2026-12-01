-- When a creator disconnects an AI agent, or Buildbase ends its grant for
-- another reason (docs/AGENTS.md), Buildbase calls the app's revoke route
-- and the app notes it here. A token minted for that person and agent
-- before then is refused from that moment (src/lib/agent/revocations.ts).
-- Only Buildbase ids; one row per person and agent, the newest end kept.
CREATE TABLE agent_revocations (
  -- The creator's Buildbase user id.
  user_id TEXT NOT NULL,
  -- The agent's Buildbase client id, or its metadata document's address.
  client_id TEXT NOT NULL CHECK (length(client_id) BETWEEN 1 AND 2000),
  -- Buildbase's reason, as user_disconnected or consent_revoked.
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 100),
  revoked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, client_id)
);
