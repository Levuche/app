-- What AI agents changed in a site's draft (docs/AGENTS.md): one row per
-- section an agent added, changed or removed, or page it put in a new
-- order. The Publish sheet lists the rows newer than the live version, so
-- the creator sees what an agent did before it goes live. Only ids and the
-- kind of change, never the settings: the draft itself holds those.
CREATE TABLE agent_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  page_id TEXT NOT NULL,
  -- The section, or NULL when the change is a page's order.
  block_id TEXT,
  block_type TEXT,
  action TEXT NOT NULL
    CHECK (action IN ('added', 'changed', 'removed', 'reordered')),
  -- The agent's Buildbase client id, and the creator it acted for.
  client_id TEXT NOT NULL CHECK (length(client_id) BETWEEN 1 AND 2000),
  user_id TEXT NOT NULL,
  changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX agent_changes_by_site ON agent_changes (site_id, changed_at);
