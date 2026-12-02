-- Selling on creator pages (#186, plan D3, D4, D11, D12): who accepted
-- what, and the three switches selling sits behind. The three record
-- tables are insert-only (the triggers below): a row is evidence, so the
-- app never changes or deletes one, and AI agents never write one (the
-- app refuses an agent before it reaches here). Purging a deleted site
-- (src/lib/delete-site.ts) leaves them too. No buyer's email and no IP
-- address is ever kept here: buyers are known to Buildbase, not to us.

-- A creator accepting a contract for a page: the Seller terms, once per
-- page per version (D4). kind names the agreement and doc_slug the
-- levuche.com page it was shown from; text_hash is the sha256 of the exact
-- text shown, so a later change to the text without a new version is seen.
CREATE TABLE consents (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id),
  -- The Buildbase user who pressed the box.
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 100),
  -- src/lib/selling/decisions.ts lists the kinds; checked there.
  kind TEXT NOT NULL CHECK (
    length(kind) BETWEEN 1 AND 40 AND kind NOT GLOB '*[^a-z0-9-]*'
  ),
  doc_slug TEXT NOT NULL CHECK (
    length(doc_slug) BETWEEN 1 AND 80 AND doc_slug NOT GLOB '*[^a-z0-9/-]*'
  ),
  version TEXT NOT NULL CHECK (length(version) BETWEEN 1 AND 40),
  text_hash TEXT NOT NULL CHECK (
    length(text_hash) = 64 AND text_hash NOT GLOB '*[^0-9a-f]*'
  ),
  accepted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  -- The creator's country as the request showed it (two capital letters),
  -- or NULL when unknown. Never the address it came from.
  country TEXT CHECK (
    country IS NULL OR (length(country) = 2 AND country NOT GLOB '*[^A-Z]*')
  ),
  -- How it was accepted: only ever in the dashboard, by a person (D10).
  -- Agents never accept anything; a new way needs a migration.
  via TEXT NOT NULL CHECK (via IN ('dashboard'))
);
CREATE INDEX consents_by_site ON consents (site_id, kind, accepted_at);

-- A creator's Put on sale press on one selling section (D4): what the sale
-- card showed when they pressed it. It goes stale only when the item,
-- variant, price, amount, currency or type changes (cardCurrent in
-- src/lib/selling/current.ts); a new terms or fee version is accepted once
-- per page instead (consents).
CREATE TABLE sale_confirmations (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id),
  -- The section (blocks.id) it was pressed on; kept after the section goes.
  block_id TEXT NOT NULL CHECK (length(block_id) BETWEEN 1 AND 100),
  -- Buildbase's item, variant and price ids.
  item_id TEXT NOT NULL CHECK (length(item_id) BETWEEN 1 AND 64),
  variant_id TEXT NOT NULL CHECK (length(variant_id) BETWEEN 1 AND 64),
  price_id TEXT NOT NULL CHECK (length(price_id) BETWEEN 1 AND 64),
  -- The price shown, in minor units (cents), and its currency.
  amount INTEGER NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL CHECK (
    length(currency) = 3 AND currency NOT GLOB '*[^a-z]*'
  ),
  -- Buildbase's item type key, such as a download.
  type_key TEXT NOT NULL CHECK (length(type_key) BETWEEN 1 AND 64),
  -- sha256 of the fee rule the card stated, never the fee itself.
  fee_rule_hash TEXT NOT NULL CHECK (
    length(fee_rule_hash) = 64 AND fee_rule_hash NOT GLOB '*[^0-9a-f]*'
  ),
  -- The Seller terms version the card stated.
  terms_version TEXT NOT NULL CHECK (length(terms_version) BETWEEN 1 AND 40),
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 100),
  confirmed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX sale_confirmations_by_block
  ON sale_confirmations (site_id, block_id, confirmed_at);

-- Which confirmations a published page version carries: the pins, as
-- version_policies pins policies. Publishing writes them; going back to an
-- older version brings its pins back with it.
CREATE TABLE version_sales (
  site_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  confirmation_id TEXT NOT NULL REFERENCES sale_confirmations (id),
  PRIMARY KEY (site_id, version, confirmation_id),
  FOREIGN KEY (site_id, version) REFERENCES versions (site_id, number)
    ON DELETE CASCADE
);
CREATE INDEX version_sales_by_confirmation ON version_sales (confirmation_id);

-- A buyer's consent on /buy, such as the EU digital-content waiver: the
-- order, the section and the wording they ticked. Never their email, name
-- or address: the order id is the link to Buildbase's own record.
CREATE TABLE buyer_consents (
  id TEXT PRIMARY KEY,
  -- Buildbase's order id.
  order_id TEXT NOT NULL CHECK (length(order_id) BETWEEN 1 AND 64),
  site_id TEXT NOT NULL REFERENCES sites (id),
  block_id TEXT NOT NULL CHECK (length(block_id) BETWEEN 1 AND 100),
  item_id TEXT NOT NULL CHECK (length(item_id) BETWEEN 1 AND 64),
  -- src/lib/selling/decisions.ts lists the kinds; checked there.
  kind TEXT NOT NULL CHECK (
    length(kind) BETWEEN 1 AND 40 AND kind NOT GLOB '*[^a-z0-9-]*'
  ),
  wording_version TEXT NOT NULL CHECK (length(wording_version) BETWEEN 1 AND 40),
  consented_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (order_id, kind)
);
CREATE INDEX buyer_consents_by_site ON buyer_consents (site_id, consented_at);

-- Insert-only: nothing changes or removes a record, whatever asks.
CREATE TRIGGER consents_no_update BEFORE UPDATE ON consents BEGIN
  SELECT RAISE(ABORT, 'consents are insert-only');
END;
CREATE TRIGGER consents_no_delete BEFORE DELETE ON consents BEGIN
  SELECT RAISE(ABORT, 'consents are insert-only');
END;
CREATE TRIGGER sale_confirmations_no_update BEFORE UPDATE ON sale_confirmations
BEGIN
  SELECT RAISE(ABORT, 'sale_confirmations are insert-only');
END;
CREATE TRIGGER sale_confirmations_no_delete BEFORE DELETE ON sale_confirmations
BEGIN
  SELECT RAISE(ABORT, 'sale_confirmations are insert-only');
END;
CREATE TRIGGER buyer_consents_no_update BEFORE UPDATE ON buyer_consents BEGIN
  SELECT RAISE(ABORT, 'buyer_consents are insert-only');
END;
CREATE TRIGGER buyer_consents_no_delete BEFORE DELETE ON buyer_consents BEGIN
  SELECT RAISE(ABORT, 'buyer_consents are insert-only');
END;

-- The page's own switch: on for pages in the selling pilot (D11). Off,
-- the page shows no selling sections at all. Staff set it.
ALTER TABLE sites ADD COLUMN selling_allowed INTEGER NOT NULL DEFAULT 0
  CHECK (selling_allowed IN (0, 1));
-- Buildbase's seller id for the page's seller (its workspace, D3), once it
-- has started selling; NULL before. Kept so a person seller is a data
-- change later, and so pausing the page can pause the seller.
ALTER TABLE sites ADD COLUMN seller_ref TEXT
  CHECK (seller_ref IS NULL OR length(seller_ref) BETWEEN 1 AND 64);
-- The Buildbase user who is the seller's account holder (D3): who agreed
-- and completed Stripe's form. NULL before selling starts.
ALTER TABLE sites ADD COLUMN selling_holder TEXT
  CHECK (selling_holder IS NULL OR length(selling_holder) BETWEEN 1 AND 100);

-- Switches the team flips without a deploy. 'selling' is the kill switch
-- (D11): off, no page takes orders, whatever else is on.
CREATE TABLE ops_flags (
  name TEXT PRIMARY KEY CHECK (name IN ('selling')),
  value INTEGER NOT NULL CHECK (value IN (0, 1)),
  -- The Buildbase user who last flipped it; NULL for the seeded row.
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- Starts off: selling opens only when the team turns it on.
INSERT INTO ops_flags (name, value) VALUES ('selling', 0);

-- Every flip of the kill switch and of a page's selling_allowed, and who
-- flipped it. Insert-only, like the records above.
CREATE TABLE selling_switches (
  id TEXT PRIMARY KEY,
  -- The page, or NULL for the kill switch.
  site_id TEXT REFERENCES sites (id),
  switch TEXT NOT NULL CHECK (switch IN ('ops_flags.selling', 'sites.selling_allowed')),
  value INTEGER NOT NULL CHECK (value IN (0, 1)),
  actor TEXT NOT NULL CHECK (length(actor) BETWEEN 1 AND 100),
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((switch = 'ops_flags.selling') = (site_id IS NULL))
);
CREATE INDEX selling_switches_by_time ON selling_switches (at);
CREATE TRIGGER selling_switches_no_update BEFORE UPDATE ON selling_switches
BEGIN
  SELECT RAISE(ABORT, 'selling_switches are insert-only');
END;
CREATE TRIGGER selling_switches_no_delete BEFORE DELETE ON selling_switches
BEGIN
  SELECT RAISE(ABORT, 'selling_switches are insert-only');
END;
