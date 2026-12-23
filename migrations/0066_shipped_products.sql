-- Shipped products (#349, #399). A product with sizes sells at several
-- prices, so its Put on sale press keeps every price it showed, not only
-- the first: 'variant:price:amount' for each, joined by commas and sorted
-- (src/lib/selling/shipped.ts). Null for anything that isn't shipped, and
-- for every press before this.
ALTER TABLE sale_confirmations ADD COLUMN choices TEXT
  CHECK (choices IS NULL OR length(choices) BETWEEN 1 AND 12000);

-- A page selling things it ships needs a Shipping and returns policy, so
-- the publish check has to tell it from a creator's other policies. It is
-- kept as kind 'other' with this topic (the kind's CHECK can't grow without
-- rebuilding a table that page versions point at), and read as the kind
-- 'shipping'. One per page, as the other named kinds.
ALTER TABLE policies ADD COLUMN topic TEXT
  CHECK (topic IS NULL OR topic = 'shipping');
CREATE UNIQUE INDEX policies_one_per_topic ON policies (site_id, topic)
  WHERE topic IS NOT NULL AND removed_at IS NULL;
