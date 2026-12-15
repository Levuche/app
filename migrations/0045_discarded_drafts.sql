-- Discard changes (app#1061): the draft goes back to the live version, and
-- the draft as it was just before is kept here, so "Put my changes back"
-- can undo the last discard. One row per site, replaced by the next
-- discard and deleted when the changes are put back.
--
-- The copy can be put back only while nothing has changed the draft since:
-- `draft_changed_at` is sites.draft_changed_at as the discard left it, and
-- a row whose site has moved on is stale (it reads as none, and the next
-- clean-up of the site's pictures deletes it).
CREATE TABLE discarded_drafts (
  site_id TEXT PRIMARY KEY REFERENCES sites (id) ON DELETE CASCADE,
  -- The whole draft, as a published version holds it (SiteSnapshot).
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot)),
  -- The Buildbase user who discarded.
  discarded_by TEXT NOT NULL,
  discarded_at TEXT NOT NULL,
  draft_changed_at TEXT NOT NULL
);

-- What an AI agent changed and the creator then discarded no longer needs
-- looking over before a publish: the row stays, marked with the discard's
-- time, and counts again if the changes are put back.
ALTER TABLE agent_changes ADD COLUMN discarded_at TEXT;
