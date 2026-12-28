-- What a membership's events still have to do (#385): an email to the
-- member, or an end to what they pay when their money went back. One row
-- for each, written before it's done, so an event sent again does nothing
-- and the daily job finishes what didn't go through. Ids, one word and
-- times only: never the member's address or name, which Buildbase keeps.
-- One of the selling tables, so no foreign key to `sites`.
CREATE TABLE member_notices (
  -- The event's id; for a reminder, its kind, membership and day; for a
  -- page that isn't live, `page:` and the page's id.
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 120),
  -- src/lib/selling/member-notices.ts (NOTICE_KINDS).
  kind TEXT NOT NULL CHECK (
    length(kind) BETWEEN 1 AND 30 AND kind NOT GLOB '*[^a-z-]*'
  ),
  -- Buildbase's subscription; the page's id for `page-gone`.
  about TEXT NOT NULL CHECK (length(about) BETWEEN 1 AND 100),
  made_at TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  done_at TEXT
);
-- The daily job looks only for what's left to do.
CREATE INDEX member_notices_left ON member_notices (made_at)
  WHERE done_at IS NULL;
