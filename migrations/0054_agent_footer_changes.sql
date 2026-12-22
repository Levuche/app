-- An AI agent's change to the site's own footer (set_footer) gets a kind
-- of its own (app#1171). It was noted as `policy`, so the Publish screen
-- called it "Policy links", and discarding the Footer part left that line
-- standing, since a discard sets aside only its own part's rows.
-- SQLite can't widen a CHECK in place: as in 0015, the table is made again
-- with the new kind and its rows copied, with discarded_at (0045).
-- footer: the site's own footer (page_id is the home page's).
-- A footer change noted as `policy` before this stays `policy` until the
-- next publish or a discard of every change: which of the two an old row
-- was isn't recorded.
CREATE TABLE agent_changes_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  page_id TEXT NOT NULL,
  -- The section, or NULL when the change is to a page or the site.
  block_id TEXT,
  block_type TEXT,
  action TEXT NOT NULL
    CHECK (action IN ('added', 'changed', 'removed', 'reordered',
                      'design', 'layout', 'sharing', 'policy', 'footer')),
  client_id TEXT NOT NULL CHECK (length(client_id) BETWEEN 1 AND 2000),
  user_id TEXT NOT NULL,
  changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  -- When the creator or an agent discarded the part it changed (0045).
  discarded_at TEXT
);

INSERT INTO agent_changes_new
  (id, site_id, page_id, block_id, block_type, action, client_id, user_id,
   changed_at, discarded_at)
SELECT id, site_id, page_id, block_id, block_type, action, client_id,
       user_id, changed_at, discarded_at
FROM agent_changes;

DROP TABLE agent_changes;
ALTER TABLE agent_changes_new RENAME TO agent_changes;
CREATE INDEX agent_changes_by_site ON agent_changes (site_id, changed_at);
