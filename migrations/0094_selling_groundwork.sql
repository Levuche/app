-- Two facts selling needs and no row held: who sells on a site, and when it
-- took its first order. It only adds: the Workers of before go on as they are.

-- The first order this site ever took, paid or free (noteFirstOrder,
-- src/lib/selling/first-order.ts). Set once, never cleared. A site with it
-- set is never purged (src/lib/delete-site.ts).
ALTER TABLE sites ADD COLUMN first_order_at TEXT
  CHECK (first_order_at IS NULL OR length(first_order_at) = 24);
-- Why a site is closing, in one plain word: noteFirstOrder writes
-- 'owner_deleted' for an order that came after the press on Delete.
ALTER TABLE sites ADD COLUMN close_reason TEXT CHECK (
  close_reason IS NULL OR (
    length(close_reason) BETWEEN 1 AND 40
    AND close_reason NOT GLOB '*[^a-z_]*'
  )
);
-- One site per BuildBase seller. seller_ref was written only when staff
-- paused a site; from now on it is written when selling starts.
CREATE UNIQUE INDEX sites_by_seller ON sites (seller_ref)
  WHERE seller_ref IS NOT NULL;
-- Which seller a site had, and when. A site can get a new seller one day: the
-- old seller's payouts, refunds and disputes go on for months, and
-- their events name only the seller. Never deleted.
CREATE TABLE site_sellers (
  -- An id from BuildBase: text of 1 to 64 characters, no fixed shape.
  seller_id TEXT PRIMARY KEY CHECK (length(seller_id) BETWEEN 1 AND 64),
  site_id TEXT NOT NULL REFERENCES sites (id),
  from_at TEXT NOT NULL CHECK (length(from_at) = 24),
  -- NULL: sells there now.
  to_at TEXT CHECK (to_at IS NULL OR length(to_at) = 24)
);
CREATE UNIQUE INDEX site_sellers_current ON site_sellers (site_id)
  WHERE to_at IS NULL;
CREATE INDEX site_sellers_by_site ON site_sellers (site_id, from_at);
CREATE TRIGGER site_sellers_no_delete BEFORE DELETE ON site_sellers BEGIN
  SELECT RAISE(ABORT, 'site_sellers rows stay');
END;
-- The country picked on Start selling, refused or not, so the first step
-- stays done on another phone and a refusal is remembered.
ALTER TABLE sites ADD COLUMN seller_country_asked TEXT CHECK (
  seller_country_asked IS NULL OR (
    length(seller_country_asked) = 2
    AND seller_country_asked NOT GLOB '*[^A-Z]*'
  )
);
ALTER TABLE sites ADD COLUMN seller_country_asked_at TEXT CHECK (
  seller_country_asked_at IS NULL OR length(seller_country_asked_at) = 24
);
-- Which site sold an item: read by the webhook.
CREATE INDEX sale_confirmations_by_item
  ON sale_confirmations (item_id, confirmed_at);
