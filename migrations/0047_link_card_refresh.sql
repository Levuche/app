-- The nightly link-card refresh (#5, sites/src/worker.ts): each link card
-- in a draft is read again about once a week, and a title, line, picture
-- or icon the creator hasn't changed since it came from the page takes
-- what the page says now. Only the draft changes; the live page follows
-- when the creator publishes (owner, 15 Dec 2026).
--
-- One row per card: the link it was read at, when, and for each field what
-- the page last gave and what the card held from it (`state`, JSON, read
-- by src/lib/link-card-refresh.ts). A field the creator changed no longer
-- matches and is left alone. Rows go with their section and site. No
-- person's data: the link and what its page says are already in the draft.
CREATE TABLE link_card_reads (
  block_id TEXT PRIMARY KEY REFERENCES blocks (id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  href TEXT NOT NULL CHECK (length(href) BETWEEN 1 AND 2048),
  state TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(state)),
  read_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  -- Reads in a row that got nothing from the page; 0 after a good one.
  misses INTEGER NOT NULL DEFAULT 0 CHECK (misses >= 0)
);

CREATE INDEX link_card_reads_by_time ON link_card_reads (read_at);

-- A section the refresh changed is noted in draft_saves as saved by it
-- (via 'refresh', user_id 'levuche'), so a save refused because of it says
-- so ("Levuche's link-card refresh changed this section…") rather than
-- naming whoever saved the section before. SQLite can't change a CHECK, so
-- the table is made again with the same rows.
CREATE TABLE draft_saves_new (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  what TEXT NOT NULL CHECK (length(what) BETWEEN 1 AND 200),
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 200),
  via TEXT NOT NULL CHECK (via IN ('person', 'agent', 'refresh')),
  saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (site_id, what)
);

INSERT INTO draft_saves_new (site_id, what, user_id, via, saved_at)
  SELECT site_id, what, user_id, via, saved_at FROM draft_saves;

DROP TABLE draft_saves;

ALTER TABLE draft_saves_new RENAME TO draft_saves;

CREATE INDEX draft_saves_by_time ON draft_saves (site_id, saved_at);
