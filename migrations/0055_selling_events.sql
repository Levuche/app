-- Selling events (#351): what Buildbase tells the app about a page's sales,
-- through the one signed webhook (/api/webhooks/buildbase, #282). One row
-- per Buildbase event id, written once: a retry or a replay of the same id
-- fails on the primary key and changes nothing (src/lib/selling-events.ts).
-- Home reads it for its two selling notices (an open dispute, a payout the
-- bank turned down), and a page's sales and refunds can be counted from it.
--
-- Ids and states only: never the buyer's name or email (a guest buyer's
-- Buildbase id is their email, so the buyer is not read at all), no
-- amounts, no Stripe failure message. Insert-only by trigger, like
-- billing_events. Purging a deleted page keeps its rows, as with the other
-- selling records (0017_selling).
CREATE TABLE selling_events (
  -- Buildbase's event id, the same on every retry.
  event_id TEXT PRIMARY KEY CHECK (event_id LIKE 'evt\_%' ESCAPE '\' AND length(event_id) <= 100),
  -- One of SELLING_EVENTS in src/lib/selling-events.ts.
  event TEXT NOT NULL CHECK (
    event IN (
      'order.paid', 'order.refunded', 'order.disputed', 'order.fulfilled',
      'payout.failed', 'payout.paid', 'seller.status_changed'
    )
  ),
  -- When Buildbase fired it (the body's timestamp), else when it came; ISO.
  event_at TEXT NOT NULL,
  -- The Levuche page it is about; NULL when none matched (outcome no-site).
  -- No foreign key, so a row outlives its page, like billing_events.
  site_id TEXT CHECK (site_id IS NULL OR length(site_id) <= 100),
  -- Buildbase's order id (order.*), else NULL.
  order_id TEXT CHECK (order_id IS NULL OR length(order_id) <= 100),
  -- Stripe's payout id (payout.*), else NULL.
  payout_id TEXT CHECK (payout_id IS NULL OR length(payout_id) <= 100),
  -- Buildbase's seller id, when the event names it.
  seller_id TEXT CHECK (seller_id IS NULL OR length(seller_id) <= 100),
  -- What the event says, in one word: order.disputed open, won or lost;
  -- order.refunded full or partial; seller.status_changed the new status;
  -- payout.failed failed and payout.paid paid; NULL for the rest.
  state TEXT CHECK (state IS NULL OR (length(state) BETWEEN 1 AND 40 AND state NOT GLOB '*[^a-z_]*')),
  -- recorded: kept for a page; no-site: no Levuche page matched it.
  outcome TEXT NOT NULL CHECK (outcome IN ('recorded', 'no-site')),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX selling_events_by_site ON selling_events (site_id, event, event_at);
CREATE INDEX selling_events_by_order ON selling_events (order_id)
  WHERE order_id IS NOT NULL;
CREATE TRIGGER selling_events_no_update BEFORE UPDATE ON selling_events
BEGIN
  SELECT RAISE(ABORT, 'selling_events is insert-only');
END;
CREATE TRIGGER selling_events_no_delete BEFORE DELETE ON selling_events
BEGIN
  SELECT RAISE(ABORT, 'selling_events is insert-only');
END;
