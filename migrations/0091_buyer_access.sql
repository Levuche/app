-- Signing in on a creator's page with an emailed link (#381): what can't be
-- used again, and how many links went out. No email, order or person is
-- here: every hash is keyed with the Worker's own secret, so it names
-- nobody without it.
CREATE TABLE buyer_access (
  -- HMAC-SHA256 of the link, the cookie, or the hour's nth link, in hex.
  hash TEXT PRIMARY KEY,
  -- link: opened already. out: a cookie its buyer signed out of.
  -- sent: a link emailed this hour, so one address gets only a few.
  kind TEXT NOT NULL CHECK (kind IN ('link', 'out', 'sent')),
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- When the row stops mattering: the nightly job removes it then.
  expires_at TEXT NOT NULL
);

CREATE INDEX buyer_access_expires ON buyer_access (expires_at);
