-- Buyers Buildbase erased, part by part (app#1572): written once what
-- Levuche kept about their orders is gone (src/lib/selling/erase-orders.ts),
-- so a part told twice, by the webhook and by the nightly look, is done
-- once. A part without a row is still to do. Which orders they were stays
-- at Buildbase, which lists every part for 400 days. No email, name or
-- order here. One of the selling tables, so no foreign key to `sites`.
CREATE TABLE buyer_erasures (
  -- Buildbase's run and part: `<run id>-<part>`.
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 3 AND 110),
  -- How many orders the part named.
  orders INTEGER NOT NULL CHECK (orders >= 0),
  -- event: the webhook. list: the nightly look at Buildbase's list.
  heard_by TEXT NOT NULL CHECK (heard_by IN ('event', 'list')),
  done_at TEXT NOT NULL
);
