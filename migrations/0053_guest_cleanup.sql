-- Freeing what idle guests leave behind (#1113). Buildbase removes a guest
-- who never gave an email after 30 days idle and sends user.deleted (by
-- guest_expired), and workspace.deleted for each of their workspaces. The
-- billing webhook (src/lib/billing-events.ts, src/lib/guest-cleanup.ts)
-- then frees that guest's pages that never went live, through the usual
-- purge of deleted pages (src/lib/delete-site.ts).
--
-- sites.guest_owner: the Buildbase user id of the guest who made the page,
-- set when a guest makes one. It is cleared when the page moves into an
-- account (#1112) and when its maker is seen signed in as a real account,
-- so a page someone kept is never freed.
ALTER TABLE sites ADD COLUMN guest_owner TEXT
  CHECK (guest_owner IS NULL OR length(guest_owner) <= 100);
CREATE INDEX sites_by_guest_owner ON sites (guest_owner)
  WHERE guest_owner IS NOT NULL;

-- billing_events: a new outcome, 'freed' (a guest's pages were set to be
-- removed), and user_id, the Buildbase user an account event names. SQLite
-- can't change a CHECK, so the table is copied as in 0029_page_badge.sql,
-- rows, indexes and insert-only triggers kept.
CREATE TABLE billing_events_next (
  event_id TEXT PRIMARY KEY CHECK (event_id LIKE 'evt\_%' ESCAPE '\' AND length(event_id) <= 100),
  event TEXT NOT NULL CHECK (length(event) BETWEEN 1 AND 100),
  event_at TEXT,
  workspace_id TEXT CHECK (workspace_id IS NULL OR length(workspace_id) <= 100),
  site_id TEXT,
  feature TEXT CHECK (feature IS NULL OR length(feature) <= 100),
  offer_slug TEXT CHECK (offer_slug IS NULL OR length(offer_slug) <= 100),
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 100),
  outcome TEXT NOT NULL CHECK (
    outcome IN (
      'offline', 'held', 'pack-locked', 'domain-lapsed', 'badge-back',
      'freed', 'kept', 'no-site', 'unmatched', 'logged', 'ignored'
    )
  ),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_id TEXT CHECK (user_id IS NULL OR length(user_id) <= 100)
);
INSERT INTO billing_events_next
  (event_id, event, event_at, workspace_id, site_id, feature, offer_slug,
   reason, outcome, received_at)
  SELECT event_id, event, event_at, workspace_id, site_id, feature,
    offer_slug, reason, outcome, received_at FROM billing_events;
DROP TRIGGER billing_events_no_update;
DROP TRIGGER billing_events_no_delete;
DROP TABLE billing_events;
ALTER TABLE billing_events_next RENAME TO billing_events;
CREATE INDEX billing_events_by_time ON billing_events (received_at);
CREATE INDEX billing_events_by_site ON billing_events (site_id, received_at);
CREATE TRIGGER billing_events_no_update BEFORE UPDATE ON billing_events
BEGIN
  SELECT RAISE(ABORT, 'billing_events is insert-only');
END;
CREATE TRIGGER billing_events_no_delete BEFORE DELETE ON billing_events
BEGIN
  SELECT RAISE(ABORT, 'billing_events is insert-only');
END;
