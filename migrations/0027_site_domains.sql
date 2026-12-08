-- Own domains (#31, #546, #590, #591): a page's own address, such as
-- www.yourname.com, served by Cloudflare for SaaS on the levuche.page zone.
-- One per page. The domain extra is a yearly Buildbase add-on (feature
-- `domain`); paid_until is when the last year paid for ends, copied from
-- Buildbase whenever the app reads it and cut short by a refund. Once it is
-- past, the domain stays connected but sends visitors to the page's
-- levuche.page address (sites/src/serve.ts).
CREATE TABLE site_domains (
  site_id TEXT PRIMARY KEY REFERENCES sites (id) ON DELETE CASCADE,
  -- Lowercase, no port, no trailing dot; one page each.
  hostname TEXT NOT NULL UNIQUE
    CHECK (length(hostname) BETWEEN 4 AND 253 AND hostname = lower(hostname)),
  -- The code the creator puts in the TXT record _levuche.<hostname>.
  verify_code TEXT NOT NULL CHECK (length(verify_code) BETWEEN 16 AND 64),
  -- When the TXT record was first read back.
  verified_at TEXT,
  -- Cloudflare's custom hostname id, once it was asked for.
  cloudflare_id TEXT,
  -- Cloudflare's status for the hostname and its certificate.
  hostname_status TEXT NOT NULL DEFAULT 'none',
  ssl_status TEXT NOT NULL DEFAULT 'none',
  -- The last thing Cloudflare said was wrong, in its words, for the page.
  problem TEXT,
  checked_at TEXT,
  -- When both statuses first read active.
  live_at TEXT,
  paid_until TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- The billing log learns one more outcome, 'domain-lapsed': the page's
-- domain year was refunded or ended, so its domain now sends visitors to
-- the levuche.page address. SQLite can't change a CHECK, so the table is
-- copied into a new one with the same columns, indexes and triggers.
CREATE TABLE billing_events_new (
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
      'offline', 'held', 'pack-locked', 'domain-lapsed', 'kept', 'no-site',
      'unmatched', 'logged', 'ignored'
    )
  ),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO billing_events_new
  (event_id, event, event_at, workspace_id, site_id, feature, offer_slug, reason, outcome, received_at)
  SELECT event_id, event, event_at, workspace_id, site_id, feature, offer_slug, reason, outcome, received_at
  FROM billing_events;
DROP TABLE billing_events;
ALTER TABLE billing_events_new RENAME TO billing_events;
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
