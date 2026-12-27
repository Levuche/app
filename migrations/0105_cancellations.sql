-- A creator taking back something they bought from Levuche within 14 days
-- of paying ("Withdraw from contract here" in Settings, under Payment). One
-- row a purchase, written when they confirm; Levuche pays it back in
-- Buildbase, and Buildbase's addon.revoked settles the row
-- (src/lib/cancel-store.ts). Only Buildbase ids: no name, address, email or
-- amount. Kept when a page is removed for good, as a payment's record, so
-- there is no foreign key.
CREATE TABLE cancellations (
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  site_id TEXT NOT NULL CHECK (length(site_id) BETWEEN 1 AND 100),
  -- The Buildbase workspace that holds the purchase, and who pressed.
  workspace_id TEXT NOT NULL CHECK (length(workspace_id) BETWEEN 1 AND 100),
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 100),
  -- The purchase's first grant in Buildbase: what addon.revoked names.
  grant_id TEXT NOT NULL CHECK (length(grant_id) BETWEEN 1 AND 100),
  -- The add-on it was, by its slug and the feature it switches on.
  offer_slug TEXT NOT NULL CHECK (length(offer_slug) BETWEEN 1 AND 100),
  feature TEXT NOT NULL CHECK (length(feature) BETWEEN 1 AND 100),
  -- When it was paid; NULL when Buildbase didn't say, for the team to check.
  paid_at TEXT,
  asked_at TEXT NOT NULL,
  -- Paid back (Buildbase's event), or closed by the Levuche team, and who.
  settled_at TEXT,
  settled_as TEXT CHECK (settled_as IN ('refunded', 'closed')),
  settled_by TEXT CHECK (settled_by IS NULL OR length(settled_by) <= 100),
  CHECK ((settled_at IS NULL) = (settled_as IS NULL)),
  -- Pressing twice, or in two tabs, asks once.
  UNIQUE (workspace_id, grant_id)
);
CREATE INDEX cancellations_open ON cancellations (asked_at)
  WHERE settled_at IS NULL;
CREATE INDEX cancellations_by_site ON cancellations (site_id, settled_at);
