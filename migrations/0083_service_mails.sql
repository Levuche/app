-- The emails Levuche sent about an order of custom work (#395), one row for
-- each kind and order, written once Buildbase took the email, so each goes
-- once however often the page, the webhook or the daily job looks.
-- No address, name or answer: only which email, for which order, and when.
CREATE TABLE service_mails (
  order_id TEXT NOT NULL REFERENCES service_orders (order_id)
    ON DELETE CASCADE,
  -- To the owner and admins: new, due and late. To the buyer: requested (a
  -- deposit, which gets no receipt yet), ready, rest and declined.
  kind TEXT NOT NULL CHECK (
    kind IN ('new', 'due', 'late', 'requested', 'ready', 'rest', 'declined')
  ),
  sent_at TEXT NOT NULL,
  PRIMARY KEY (order_id, kind)
);
