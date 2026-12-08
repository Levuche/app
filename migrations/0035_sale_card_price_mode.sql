-- Pay what you want on the sale card (#357). A Put on sale press keeps how
-- the price is paid: a fixed price (amount), or pay what you want with
-- the least a buyer pays (minimum, kept in amount too), an optional
-- suggested amount and an optional most. Amounts are in minor units.
-- Numbered after dev's 0033 so the two branches don't collide.
ALTER TABLE sale_confirmations ADD COLUMN price_mode TEXT NOT NULL
  DEFAULT 'fixed' CHECK (price_mode IN ('fixed', 'pwyw'));
ALTER TABLE sale_confirmations ADD COLUMN minimum INTEGER
  CHECK (minimum IS NULL OR minimum >= 0);
ALTER TABLE sale_confirmations ADD COLUMN suggested INTEGER
  CHECK (suggested IS NULL OR suggested >= 0);
ALTER TABLE sale_confirmations ADD COLUMN maximum INTEGER
  CHECK (maximum IS NULL OR maximum >= 0);
