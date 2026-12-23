-- How a buyer's order of custom work is going (#395): when it was paid and
-- is due, started, delivered (a note, a link and one file) or turned down.
-- Buildbase keeps the money and the fulfilment; this is what the order page
-- and the Requests screen say about it, and what Buildbase has no field for.
--
-- The delivered file is in R2 under `service-files/<file_id>`, served only by
-- the order page to someone with the order's token.
-- Paid is the first time Levuche saw the order paid, or its deposit.
ALTER TABLE service_orders ADD COLUMN paid_at TEXT;
-- paid_at and the delivery time the buyer was told.
ALTER TABLE service_orders ADD COLUMN due_at TEXT;
ALTER TABLE service_orders ADD COLUMN started_at TEXT;
ALTER TABLE service_orders ADD COLUMN start_note TEXT
  CHECK (start_note IS NULL OR length(start_note) BETWEEN 1 AND 500);
ALTER TABLE service_orders ADD COLUMN delivered_at TEXT;
ALTER TABLE service_orders ADD COLUMN delivery_note TEXT
  CHECK (delivery_note IS NULL OR length(delivery_note) BETWEEN 1 AND 500);
ALTER TABLE service_orders ADD COLUMN delivery_link TEXT
  CHECK (delivery_link IS NULL OR delivery_link LIKE 'https://%');
ALTER TABLE service_orders ADD COLUMN file_id TEXT;
ALTER TABLE service_orders ADD COLUMN file_name TEXT;
ALTER TABLE service_orders ADD COLUMN file_type TEXT;
ALTER TABLE service_orders ADD COLUMN file_bytes INTEGER;
-- The one time the delivered file was replaced.
ALTER TABLE service_orders ADD COLUMN file_replaced_at TEXT;
-- The creator couldn't take it: a full refund, with a note if they wrote one.
ALTER TABLE service_orders ADD COLUMN declined_at TEXT;
ALTER TABLE service_orders ADD COLUMN decline_note TEXT
  CHECK (decline_note IS NULL OR length(decline_note) BETWEEN 1 AND 500);
-- The first time Levuche saw all of it refunded.
ALTER TABLE service_orders ADD COLUMN refunded_at TEXT;
CREATE INDEX service_orders_by_due ON service_orders (due_at)
  WHERE delivered_at IS NULL AND refunded_at IS NULL;
