-- Buildbase's billing events (#282), received at /api/webhooks/buildbase:
-- one row per event id, so a retry or a replay changes nothing, and the
-- Levuche team's log of what each one did (/staff). Only Buildbase ids,
-- slugs and reasons: no names, emails, amounts or payment details.
-- Insert-only: triggers abort any UPDATE or DELETE.
CREATE TABLE billing_events (
  -- Buildbase's event id (evt_...), the same on every retry.
  event_id TEXT PRIMARY KEY CHECK (event_id LIKE 'evt\_%' ESCAPE '\' AND length(event_id) <= 100),
  -- The event's name as Buildbase sent it, such as addon.revoked.
  event TEXT NOT NULL CHECK (length(event) BETWEEN 1 AND 100),
  -- When Buildbase says the event happened (the body's timestamp).
  event_at TEXT,
  -- The Buildbase workspace it names, and the site of that workspace when
  -- there is one. No foreign key: sites rows are never deleted (#26).
  workspace_id TEXT CHECK (workspace_id IS NULL OR length(workspace_id) <= 100),
  site_id TEXT,
  -- The add-on's feature: site or pack-<name>; null when not an add-on
  -- event or when it couldn't be matched.
  feature TEXT CHECK (feature IS NULL OR length(feature) <= 100),
  -- The add-on's slug in Buildbase, as the event named it.
  offer_slug TEXT CHECK (offer_slug IS NULL OR length(offer_slug) <= 100),
  -- Buildbase's reason (addon.revoked: refunded, admin_revoked, ...;
  -- addon.expired: expired; payment.refunded: full or partial).
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 100),
  -- What the app did (src/lib/billing-events.ts, OUTCOMES).
  outcome TEXT NOT NULL CHECK (
    outcome IN (
      'offline', 'held', 'pack-locked', 'kept', 'no-site', 'unmatched',
      'logged', 'ignored'
    )
  ),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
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

-- A page Levuche took offline because Buildbase took its payment back
-- (#282): Buildbase's reason (refunded, expired, ...) and when. The creator
-- sees why on Home; putting the page back online (which needs the page to be
-- bought) clears it, and unpausing a held page gives back offline, not live.
ALTER TABLE sites ADD COLUMN billing_hold TEXT
  CHECK (billing_hold IS NULL OR length(billing_hold) <= 100);
ALTER TABLE sites ADD COLUMN billing_hold_at TEXT;
