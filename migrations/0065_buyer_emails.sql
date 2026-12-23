-- Emails a creator writes to their buyers (#279), sent by the sites Worker's
-- five-minute job (src/lib/selling/buyer-email-run.ts). Only buyers who
-- ticked the buy page's box are ever in one: a `seller-news` row in
-- buyer_consents. No buyer's email address, name or order details are kept
-- in any of these tables: each address is read from Buildbase by order id
-- at the moment of sending.

-- One email, as its creator wrote it.
CREATE TABLE buyer_emails (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- The Buildbase user who pressed Send.
  sent_by TEXT NOT NULL,
  -- The seller's name as buyers know it, at the time.
  seller_name TEXT NOT NULL CHECK (length(seller_name) BETWEEN 1 AND 200),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 5000),
  -- The product whose buyers it goes to; NULL for every product's.
  item_id TEXT,
  -- queued: not started yet, so it can be cancelled whole. sending: some
  -- have gone. sent: done. cancelled: stopped before any went. stopped:
  -- ended with some never sent (the creator, or too old to send).
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sending', 'sent', 'cancelled', 'stopped')),
  created_at TEXT NOT NULL,
  -- A few minutes after created_at, so a mistake can be undone.
  send_after TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX buyer_emails_by_site ON buyer_emails (site_id, created_at);
CREATE INDEX buyer_emails_by_status ON buyer_emails (status, send_after);

-- Who one email goes to: orders, never addresses.
CREATE TABLE buyer_email_recipients (
  -- 32 random hex characters: also the code in this copy's stop link.
  id TEXT PRIMARY KEY CHECK (length(id) = 32),
  email_id TEXT NOT NULL REFERENCES buyer_emails (id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- Buildbase's order id, whose buyer said yes, and when they did.
  order_id TEXT NOT NULL,
  yes_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'sent', 'skipped', 'failed')),
  tries INTEGER NOT NULL DEFAULT 0,
  -- A one-way hash of the page and the address, written just before
  -- sending, so the stop link knows whose yes to end.
  email_key TEXT CHECK (email_key IS NULL OR length(email_key) = 64),
  -- The last try.
  at TEXT,
  UNIQUE (email_id, order_id)
);
CREATE INDEX buyer_email_recipients_waiting
  ON buyer_email_recipients (email_id, status);
CREATE INDEX buyer_email_recipients_sent
  ON buyer_email_recipients (status, at);
CREATE INDEX buyer_email_recipients_by_site
  ON buyer_email_recipients (site_id);

-- Buyers who asked a page to stop, by the same hash. Only a yes given after
-- stopped_at (ticking the box on a later purchase) starts emails again.
CREATE TABLE buyer_email_stops (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  email_key TEXT NOT NULL CHECK (length(email_key) = 64),
  stopped_at TEXT NOT NULL,
  PRIMARY KEY (site_id, email_key)
);
