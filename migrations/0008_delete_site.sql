-- Deleting a site (#26). A deleted site goes offline at once and its owner
-- can bring it back as it was for 30 days (RESTORE_DAYS in src/lib/db.ts).
-- After that, its pages, versions, pictures and reports are removed for good
-- and its address is freed (src/lib/delete-site.ts). The row itself stays,
-- emptied, so the moderation log keeps its history.

-- When it was deleted; null while it isn't.
ALTER TABLE sites ADD COLUMN deleted_at TEXT;
-- The status it had, which bringing it back gives back.
ALTER TABLE sites ADD COLUMN status_before_delete TEXT CHECK (
  status_before_delete IS NULL
  OR status_before_delete IN ('unpublished', 'live', 'offline', 'paused')
);
-- When its content was removed for good.
ALTER TABLE sites ADD COLUMN purged_at TEXT;

CREATE INDEX sites_to_purge ON sites (deleted_at)
  WHERE status = 'deleted' AND purged_at IS NULL;
