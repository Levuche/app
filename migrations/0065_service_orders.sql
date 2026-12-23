-- A buyer's order of custom work (#348, #395). Buildbase's guest checkout
-- has no field for the answers to a creator's questions, so Levuche keeps
-- them: written by the buy page once Buildbase started the checkout, shown
-- to the page's owner and admins (seeSales) only for a paid order, never on
-- the live page, never to an AI agent and never logged.
--
-- No buyer's name, email or address is kept as such: the order id is the
-- link to Buildbase's own record. An answer holds what the buyer typed, so
-- it may be personal; the daily job deletes it (#395).
--
-- Not consent records, so not insert-only: purgeDeletedSites
-- (src/lib/delete-site.ts) removes a page's rows with the page.
-- Numbered after the bookings drafts' 0062 and 0063.
CREATE TABLE service_orders (
  -- Buildbase's order id.
  order_id TEXT PRIMARY KEY CHECK (
    length(order_id) = 24 AND order_id NOT GLOB '*[^a-f0-9]*'
  ),
  site_id TEXT NOT NULL REFERENCES sites (id),
  -- The section it was bought from.
  block_id TEXT NOT NULL,
  -- The service's name when it was ordered, and the package's, if named.
  title TEXT NOT NULL,
  package TEXT,
  -- The delivery time the buyer was told, in days.
  delivery_days INTEGER NOT NULL CHECK (delivery_days BETWEEN 1 AND 60),
  -- Opens the buyer's own order page, for the "Your order is ready" email.
  -- Never shown to the creator, an agent or a log, and emptied by the daily
  -- job 30 days after the work was delivered, or a week after a refund.
  order_token TEXT CHECK (length(order_token) BETWEEN 1 AND 512),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX service_orders_by_site ON service_orders (site_id, created_at);

CREATE TABLE order_answers (
  order_id TEXT NOT NULL REFERENCES service_orders (order_id)
    ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES sites (id),
  -- The order the questions were asked in.
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 4),
  question_key TEXT NOT NULL,
  -- The question's words when it was asked: they can change later.
  question TEXT NOT NULL,
  answer TEXT NOT NULL CHECK (length(answer) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (order_id, question_key)
);
CREATE INDEX order_answers_by_site ON order_answers (site_id);
