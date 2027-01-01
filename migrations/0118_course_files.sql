-- Files inside lessons (docs/COURSES.md, "Files"): since when nothing shows
-- one, so it goes a while after that and not a while after its upload; and
-- a page's own limits, where the team gave it others than everybody has
-- (src/lib/courses/media-limits.ts).
ALTER TABLE course_media ADD COLUMN unused_since TEXT;
CREATE INDEX course_media_unused ON course_media (unused_since)
  WHERE unused_since IS NOT NULL;
-- What is still on its way, for the nightly look.
CREATE INDEX course_media_open ON course_media (created_at)
  WHERE state IN ('waiting', 'uploading', 'processing');

CREATE TABLE course_limits (
  site_id TEXT PRIMARY KEY REFERENCES sites (id),
  -- NULL: as everybody.
  stored_minutes INTEGER CHECK (stored_minutes >= 0),
  watched_minutes INTEGER CHECK (watched_minutes >= 0),
  file_bytes INTEGER CHECK (file_bytes >= 0),
  -- Who on the team, and when.
  set_by TEXT NOT NULL CHECK (length(set_by) BETWEEN 1 AND 64),
  set_at TEXT NOT NULL
);
