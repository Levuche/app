-- The "Get your own page" badge (#8): a small floating link to Levuche's
-- sign-up in the bottom-left corner of every live page. 1: shown, the
-- default for every page, old and new. 0: hidden, which only a page holding
-- the no-badge add-on can choose; when that add-on ends, the billing
-- webhook sets it back to 1. Not part of the draft: like hide_from_search it
-- applies at once, so the sites Worker reads it with each request.
ALTER TABLE sites ADD COLUMN show_badge INTEGER NOT NULL DEFAULT 1
  CHECK (show_badge IN (0, 1));

-- A new outcome for billing_events (src/lib/billing-events.ts, OUTCOMES):
-- 'badge-back', the no-badge add-on ended, so the page shows the badge
-- again. SQLite can't change a CHECK, so the table is copied into a new one
-- with the longer list, rows, indexes and insert-only triggers kept.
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
      'kept', 'no-site', 'unmatched', 'logged', 'ignored'
    )
  ),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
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
