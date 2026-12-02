-- What AI agents asked to do beyond the draft (docs/AGENTS.md): publish,
-- change the address, delete a page, invite someone, buy a page and the
-- like. Each creator chooses, per group, whether an agent asks first (a
-- confirm link the creator opens in Levuche) or acts at once; either way
-- the request is kept here, so this is the record of what agents did.

-- One row per thing an agent asked for. The agent's own words never reach
-- the creator: summary is written by the app from args.
CREATE TABLE agent_requests (
  -- 128-bit random, hex: the confirm link's id.
  id TEXT PRIMARY KEY CHECK (length(id) = 32),
  user_id TEXT NOT NULL,
  client_id TEXT NOT NULL CHECK (length(client_id) BETWEEN 1 AND 2000),
  workspace_id TEXT,
  tool TEXT NOT NULL CHECK (length(tool) BETWEEN 1 AND 100),
  grp TEXT NOT NULL
    CHECK (grp IN ('live', 'manage', 'delete', 'team', 'billing')),
  -- The checked input, as JSON.
  args TEXT NOT NULL CHECK (length(args) <= 8000),
  summary TEXT NOT NULL CHECK (length(summary) <= 2000),
  -- What the request rested on when the agent asked (the draft's time, the
  -- live version, the address), as JSON, to show what changed since.
  basis TEXT NOT NULL DEFAULT '{}' CHECK (length(basis) <= 4000),
  request_key TEXT NOT NULL CHECK (length(request_key) BETWEEN 1 AND 100),
  mode TEXT NOT NULL CHECK (mode IN ('ask', 'allow')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'done', 'failed', 'declined',
                      'expired', 'cancelled')),
  -- What came of it, as JSON, once it ran.
  outcome TEXT CHECK (outcome IS NULL OR length(outcome) <= 4000),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL,
  decided_at TEXT,
  UNIQUE (user_id, client_id, request_key)
);

CREATE INDEX agent_requests_waiting
  ON agent_requests (user_id, status, expires_at);
CREATE INDEX agent_requests_by_time ON agent_requests (user_id, created_at);

-- Each creator's choice per group. No row means "ask"; buying a page
-- always asks, so it has no row.
CREATE TABLE agent_settings (
  user_id TEXT NOT NULL,
  grp TEXT NOT NULL CHECK (grp IN ('live', 'manage', 'delete', 'team')),
  mode TEXT NOT NULL CHECK (mode IN ('ask', 'allow')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, grp)
);
