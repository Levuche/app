-- Agents' waiting requests reach the person who may approve them (#786).
-- A request now says who it waits on: the creator whose agent asked
-- ('you'), the page's owner ('owner': Seller terms, payments) or an owner
-- or admin ('owner_or_admin': Put on sale, refunds, a publish that sells).
-- Selling steps get their own group, `selling`, which always asks, like
-- `billing`. Once someone confirms, a request can still wait on Stripe or
-- Buildbase (`waiting_outside`), with nothing left for the agent to do.
-- `agent_name` is the agent's own title from its sign-in (shown to the
-- person who confirms and kept on what they confirmed); `decided_by` is who
-- confirmed or declined, which is no longer always the creator who asked.
--
-- SQLite can't change a CHECK, so the table is copied into a new one with
-- the same columns, plus the new ones, and the same indexes.
CREATE TABLE agent_requests_new (
  id TEXT PRIMARY KEY CHECK (length(id) = 32),
  user_id TEXT NOT NULL,
  client_id TEXT NOT NULL CHECK (length(client_id) BETWEEN 1 AND 2000),
  workspace_id TEXT,
  tool TEXT NOT NULL CHECK (length(tool) BETWEEN 1 AND 100),
  grp TEXT NOT NULL
    CHECK (grp IN ('live', 'manage', 'delete', 'team', 'billing', 'selling')),
  args TEXT NOT NULL CHECK (length(args) <= 8000),
  summary TEXT NOT NULL CHECK (length(summary) <= 2000),
  basis TEXT NOT NULL DEFAULT '{}' CHECK (length(basis) <= 4000),
  request_key TEXT NOT NULL CHECK (length(request_key) BETWEEN 1 AND 100),
  mode TEXT NOT NULL CHECK (mode IN ('ask', 'allow')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'done', 'failed', 'declined',
                      'expired', 'cancelled')),
  outcome TEXT CHECK (outcome IS NULL OR length(outcome) <= 4000),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL,
  decided_at TEXT,
  -- Who may confirm it: the asking creator, the owner, or owner or admin.
  waiting_on TEXT NOT NULL DEFAULT 'you'
    CHECK (waiting_on IN ('you', 'owner', 'owner_or_admin')),
  -- Confirmed, and now waiting on Stripe or Buildbase to finish their part.
  waiting_outside TEXT
    CHECK (waiting_outside IS NULL OR waiting_outside IN ('stripe', 'buildbase')),
  agent_name TEXT
    CHECK (agent_name IS NULL OR length(agent_name) BETWEEN 1 AND 80),
  decided_by TEXT
    CHECK (decided_by IS NULL OR length(decided_by) BETWEEN 1 AND 100),
  UNIQUE (user_id, client_id, request_key)
);

INSERT INTO agent_requests_new
  (id, user_id, client_id, workspace_id, tool, grp, args, summary, basis,
   request_key, mode, status, outcome, created_at, expires_at, decided_at,
   decided_by)
SELECT id, user_id, client_id, workspace_id, tool, grp, args, summary, basis,
  request_key, mode, status, outcome, created_at, expires_at, decided_at,
  CASE WHEN decided_at IS NULL THEN NULL ELSE user_id END
FROM agent_requests;

DROP TABLE agent_requests;
ALTER TABLE agent_requests_new RENAME TO agent_requests;

CREATE INDEX agent_requests_waiting
  ON agent_requests (user_id, status, expires_at);
CREATE INDEX agent_requests_by_time ON agent_requests (user_id, created_at);
-- A page's waiting requests, for everyone on its team who may approve them.
CREATE INDEX agent_requests_by_page
  ON agent_requests (workspace_id, status, expires_at);

-- What a person confirmed for an agent's request keeps which request and
-- which agent it was (#786). Both NULL when it was done without an agent.
-- consents and sale_confirmations stay insert-only (0017's triggers).
ALTER TABLE consents ADD COLUMN request_id TEXT CHECK (
  request_id IS NULL OR (length(request_id) = 32
    AND request_id NOT GLOB '*[^0-9a-f]*')
);
ALTER TABLE consents ADD COLUMN agent_name TEXT CHECK (
  agent_name IS NULL OR length(agent_name) BETWEEN 1 AND 80
);
ALTER TABLE sale_confirmations ADD COLUMN request_id TEXT CHECK (
  request_id IS NULL OR (length(request_id) = 32
    AND request_id NOT GLOB '*[^0-9a-f]*')
);
ALTER TABLE sale_confirmations ADD COLUMN agent_name TEXT CHECK (
  agent_name IS NULL OR length(agent_name) BETWEEN 1 AND 80
);
