-- What live sections show on live pages, read again by itself (#253): a
-- channel's newest videos, a blog's posts, a podcast's episodes, a GitHub
-- repository, a profile's repositories and an npm package. A published
-- version never changes, so what came out since is kept here, and a live
-- page draws it over what the version was published with
-- (src/lib/live-refresh.ts). Read by the sites Worker's cron, never by a
-- visit.
--
-- One row per such section on a live page. `source` is what its link names
-- (ui's sourceId): a row counts only while the live section's link is still
-- that. `data` is the section's kept data (src/lib/live-sections.ts), as
-- published until the first read here. `changed_at` moves only when what the page shows
-- does, and is part of the page's cache key. No person's data: only what
-- the other site publishes for anyone.
CREATE TABLE live_reads (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  block_id TEXT NOT NULL,
  type TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '' CHECK (length(source) <= 2100),
  data TEXT CHECK (data IS NULL OR json_valid(data)),
  -- When `data` was read; null until there is some.
  read_at TEXT,
  changed_at TEXT,
  -- When it's next read, pushed further after each read in a row that got
  -- nothing (`misses`); what it had stays.
  next_at TEXT NOT NULL,
  misses INTEGER NOT NULL DEFAULT 0 CHECK (misses >= 0),
  PRIMARY KEY (site_id, block_id)
);

CREATE INDEX live_reads_due ON live_reads (next_at);
