-- The private address a creator's own calendar app reads their bookings
-- from (#372): <app>/api/calendar/<code>/bookings.ics. A site has one at a
-- time: making a new one ends the one before, and it can be ended with
-- none after it. The code is kept as it is, as preview_links' is, so the
-- Bookings screen can show the address again to copy. No booking and
-- nothing of a buyer's is kept here: they are read from Buildbase each time.
CREATE TABLE booking_feeds (
  code TEXT PRIMARY KEY CHECK (length(code) = 32),
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- The workspace that made it: an address works only while the page is
  -- still in it, so a page that changes hands takes no address with it.
  workspace_id TEXT NOT NULL,
  made_by TEXT NOT NULL,
  made_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ended_at TEXT
);
CREATE UNIQUE INDEX booking_feeds_open ON booking_feeds (site_id)
  WHERE ended_at IS NULL;
