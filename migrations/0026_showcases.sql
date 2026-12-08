-- Showcase pages (#565): a page the Levuche team made for a creator from
-- their public profile, waiting for them to claim it. It's never public
-- before the claim: it opens only at a share link (/showcase/<token> on
-- the app), it can't be published, and its address on levuche.page shows
-- nothing, while its handle stays held for it.
--
-- Only the platform and the public handle are kept about the creator:
-- nothing else from their account.

-- The account it was made for, as '<platform>:<handle>' (instagram:maya),
-- or NULL for an ordinary page.
ALTER TABLE sites ADD COLUMN showcase_for TEXT
  CHECK (showcase_for IS NULL OR length(showcase_for) BETWEEN 3 AND 80);
-- The Levuche team member (Buildbase user id) who made it a showcase.
ALTER TABLE sites ADD COLUMN showcase_by TEXT;
-- When it ends if nobody claims it (#569 takes it down then).
ALTER TABLE sites ADD COLUMN showcase_ends_at TEXT;

-- Share links: each press of Share makes a new one that works for 24 hours.
-- Only the token's SHA-256 is kept, so the table can't be read back into
-- working links. Ending, turning back or deleting the showcase ends them
-- all (the read checks the site is still a showcase).
CREATE TABLE showcase_links (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  made_by TEXT NOT NULL,
  made_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ends_at TEXT NOT NULL
);
CREATE INDEX showcase_links_by_site ON showcase_links (site_id, ends_at);
