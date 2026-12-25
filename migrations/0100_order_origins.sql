-- Where an order came from: the page and section that sold it, the version
-- that was live, the language it was drawn in, and the texts the buyer was
-- shown, by their hashes. Written once by the buy page, after Buildbase made
-- the order (src/lib/selling/order-origins.ts). Ids and hashes only: never a
-- buyer's name, email or words. An id from outside is text of 1 to 64
-- characters. One of the selling tables (docs/DATABASE.md, "Two groups of
-- tables"), so it has no foreign key to `sites`: the store checks the site.
CREATE TABLE order_origins (
  order_id TEXT PRIMARY KEY CHECK (length(order_id) BETWEEN 1 AND 64),
  seller_id TEXT NOT NULL CHECK (length(seller_id) BETWEEN 1 AND 64),
  site_id TEXT NOT NULL CHECK (length(site_id) BETWEEN 1 AND 100),
  workspace_id TEXT NOT NULL CHECK (length(workspace_id) BETWEEN 1 AND 100),
  -- The live version it was sold from; NULL only on a row worked out later.
  site_version INTEGER CHECK (site_version IS NULL OR site_version > 0),
  page_id TEXT,
  block_id TEXT,
  item_id TEXT,
  type_key TEXT,
  -- The Put on sale press it was sold at (sale_confirmations.id).
  confirmation_id TEXT,
  -- [{"kind","policyId","versionId","number","hash"}], as pinned then.
  policies TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(policies)),
  -- "Buying from a creator" as it stood, and the hash of its text.
  buyer_terms_version TEXT,
  buyer_terms_hash TEXT CHECK (
    buyer_terms_hash IS NULL OR length(buyer_terms_hash) = 64
  ),
  -- The language the page was drawn in, such as en or pt-br.
  locale TEXT CHECK (locale IS NULL OR length(locale) BETWEEN 2 AND 35),
  -- buy: at the press. Another word says how it was worked out later.
  source TEXT NOT NULL DEFAULT 'buy' CHECK (
    length(source) BETWEEN 1 AND 40 AND source NOT GLOB '*[^a-z_-]*'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX order_origins_by_seller ON order_origins (seller_id, created_at);
CREATE INDEX order_origins_by_site ON order_origins (site_id, created_at);
CREATE TRIGGER order_origins_no_update BEFORE UPDATE ON order_origins BEGIN
  SELECT RAISE(ABORT, 'order_origins is insert-only');
END;
CREATE TRIGGER order_origins_no_delete BEFORE DELETE ON order_origins BEGIN
  SELECT RAISE(ABORT, 'order_origins is insert-only');
END;
