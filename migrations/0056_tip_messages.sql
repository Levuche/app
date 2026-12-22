-- A fan's private message with a tip (#361, #342 decision 2.a, the owner's
-- yes on 18 Dec 2026). Buildbase has no place for it, so Levuche keeps it:
-- one optional message of up to 300 characters per order, written by the
-- buy page only after Buildbase started the checkout, shown to the page's
-- owner and admins (seeSales) beside paid orders only, never on the live
-- page and never to an AI agent. No email, name or address is kept: the
-- order id is the link to Buildbase's own record.
--
-- Not a consent record, so not insert-only: purgeDeletedSites
-- (src/lib/delete-site.ts) removes a page's messages with the page. A
-- buyer's erasure request is handled by hand for now: delete their row by
-- order id (Buildbase's guest erasure doesn't say which orders it erased).
CREATE TABLE tip_messages (
  -- Buildbase's order id: one message per order.
  order_id TEXT PRIMARY KEY CHECK (
    length(order_id) = 24 AND order_id NOT GLOB '*[^a-f0-9]*'
  ),
  site_id TEXT NOT NULL REFERENCES sites (id),
  -- Characters, as SQLite counts text: the same 300 as TIP_MESSAGE_MAX.
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 300),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX tip_messages_by_site ON tip_messages (site_id, created_at);
