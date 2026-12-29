-- How another app checks that an event came from Levuche (docs/SITES.md,
-- "Events to other apps"). Zapier, Make and n8n can't check a signature
-- without code, but they can look for a secret sent with each event.
--
-- 'secret': the address's secret goes along with each event, in a header.
-- 'signature': it only signs the event, and is never sent. Addresses made
-- before this stay so. Changing it always makes a new secret, so one that
-- was sent along never goes on to sign alone.
ALTER TABLE event_addresses ADD COLUMN check_by TEXT NOT NULL
  DEFAULT 'signature' CHECK (check_by IN ('secret', 'signature'));
-- When the secret was made, shown beside its last 4 characters so an owner
-- can tell which one the other app has. NULL: when the address was added.
ALTER TABLE event_addresses ADD COLUMN secret_at TEXT;
