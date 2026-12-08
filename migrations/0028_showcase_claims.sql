-- Claiming a showcase page (#566, #567, #569). The creator opens a share
-- link, signs in, pays the one-time page fee on a workspace of their own,
-- and the page moves into it: a page's data hangs off sites.id, so moving
-- it is sites.workspace_id. Buildbase ids only: no names or emails.

-- The person the page was made for asked for it to come down, from its
-- banner: it ended then, and the account isn't made a showcase again.
ALTER TABLE sites ADD COLUMN showcase_removed_at TEXT;

-- One row per person claiming a showcase. 'paying' while they're at the
-- checkout, 'claimed' once the page moved into their workspace, 'lost'
-- when someone else's paid claim got there first (the team refunds it).
CREATE TABLE showcase_claims (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- The claimer's Buildbase user id.
  user_id TEXT NOT NULL,
  -- The workspace made for them, which the page fee is bought on and the
  -- page moves into; and the team's workspace it came from.
  workspace_id TEXT NOT NULL,
  from_workspace_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paying'
    CHECK (status IN ('paying', 'claimed', 'lost')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  done_at TEXT
);
CREATE INDEX showcase_claims_by_user ON showcase_claims (user_id, status);
CREATE INDEX showcase_claims_by_site ON showcase_claims (site_id);
