-- Preview links: the draft (and later a published version) at
-- <sites address>/preview/<handle>/<code>, drawn by the sites Worker for
-- anyone with the link, for 24 hours or 7 days (sites/src/preview.ts).
-- A site has one link at a time: making a new one ends the one before, and
-- Settings can end it early (ends_at is moved to the moment it ended). The
-- code is kept as it is, so Settings can show the link again to copy.
-- version is NULL for the draft; it leaves room for a link to a published
-- version.
CREATE TABLE preview_links (
  code TEXT PRIMARY KEY CHECK (length(code) = 32),
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- The workspace that made it: a link works only while the page is still
  -- in it, so a page that changes hands takes no link with it.
  workspace_id TEXT NOT NULL,
  version INTEGER,
  made_by TEXT NOT NULL,
  made_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ends_at TEXT NOT NULL
);
CREATE INDEX preview_links_by_site ON preview_links (site_id, ends_at);

-- The private links at the app's /draft/<token> that are already shared
-- keep working for 7 days from this migration, then end, with a notice in
-- Settings until then. No new one is made after it.
ALTER TABLE sites ADD COLUMN preview_token_ends_at TEXT;
UPDATE sites
SET preview_token_ends_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+7 days')
WHERE preview_token IS NOT NULL;
