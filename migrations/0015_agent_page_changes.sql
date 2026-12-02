-- AI agents can now change a site's design, a page's layout and its
-- search and sharing words too (docs/AGENTS.md), so the Publish screen
-- lists those beside the sections. SQLite can't widen a CHECK in place:
-- the table is made again with the new kinds of change and its rows copied.
-- design: the site's design (page_id is the home page's).
-- layout: a page's layout on bigger screens.
-- sharing: the home page's search and sharing title and description, or
--   tagging links to other sites.
-- policy: the links to the creator's own policy pages elsewhere. (Policies
--   written in Levuche aren't listed: the creator publishes each version.)
CREATE TABLE agent_changes_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  page_id TEXT NOT NULL,
  -- The section, or NULL when the change is to a page or the site.
  block_id TEXT,
  block_type TEXT,
  action TEXT NOT NULL
    CHECK (action IN ('added', 'changed', 'removed', 'reordered',
                      'design', 'layout', 'sharing', 'policy')),
  client_id TEXT NOT NULL CHECK (length(client_id) BETWEEN 1 AND 2000),
  user_id TEXT NOT NULL,
  changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO agent_changes_new
  (id, site_id, page_id, block_id, block_type, action, client_id, user_id,
   changed_at)
SELECT id, site_id, page_id, block_id, block_type, action, client_id,
       user_id, changed_at
FROM agent_changes;

DROP TABLE agent_changes;
ALTER TABLE agent_changes_new RENAME TO agent_changes;
CREATE INDEX agent_changes_by_site ON agent_changes (site_id, changed_at);
