-- Tools a page's owner turns on by pasting an ID (docs/SITES.md, "Tools on
-- a page"): a chat button, visit counters and ad pixels, on the page's own
-- domain. Only the ID is kept, never code: Levuche writes every script
-- (src/lib/page-tools.ts).
CREATE TABLE page_tools (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- One of TOOLS in src/lib/page-tools.ts.
  tool TEXT NOT NULL CHECK (length(tool) BETWEEN 2 AND 30),
  -- The ID the tool gave the owner. Public by nature: any visitor of a page
  -- with the tool can read it.
  value TEXT NOT NULL CHECK (length(value) BETWEEN 4 AND 80),
  is_on INTEGER NOT NULL DEFAULT 1 CHECK (is_on IN (0, 1)),
  -- Who pasted this ID, so a page can say when they've left the team.
  added_by TEXT NOT NULL CHECK (length(added_by) BETWEEN 1 AND 200),
  added_at TEXT NOT NULL,
  changed_at TEXT NOT NULL,
  PRIMARY KEY (site_id, tool)
);

-- What was changed, by whom and when: added, changed, on, off or removed.
-- An ID isn't kept here, only its tool.
CREATE TABLE page_tool_changes (
  id INTEGER PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  tool TEXT NOT NULL CHECK (length(tool) BETWEEN 2 AND 30),
  what TEXT NOT NULL CHECK (what IN ('added', 'changed', 'on', 'off', 'removed')),
  who TEXT NOT NULL CHECK (length(who) BETWEEN 1 AND 200),
  at TEXT NOT NULL
);
CREATE INDEX page_tool_changes_by_site ON page_tool_changes (site_id, id);

-- The Levuche team's off switches (/staff). A row stops what it names from
-- the next visit on, with no release: 'all', 'tool:<name>' or
-- 'site:<site id>'. Taking the row away starts it again.
CREATE TABLE page_tool_stops (
  what TEXT PRIMARY KEY CHECK (
    what = 'all' OR what LIKE 'tool:_%' OR what LIKE 'site:_%'
  ),
  why TEXT NOT NULL CHECK (length(why) BETWEEN 1 AND 500),
  who TEXT NOT NULL CHECK (length(who) BETWEEN 1 AND 200),
  at TEXT NOT NULL
);

-- Pages whose owner asked for tools without a domain of their own, once
-- each, so the team can count them.
CREATE TABLE page_tool_wishes (
  site_id TEXT PRIMARY KEY REFERENCES sites (id) ON DELETE CASCADE,
  who TEXT NOT NULL CHECK (length(who) BETWEEN 1 AND 200),
  at TEXT NOT NULL
);

-- A page's test link: its draft at its levuche.page address with its tools
-- running, for whoever has the link, before it has a domain or is bought.
-- One a page; a new one ends the one before. The code is kept as it is, as
-- preview_links' is, so the screen can show the link again.
CREATE TABLE page_tool_tests (
  site_id TEXT PRIMARY KEY REFERENCES sites (id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE CHECK (length(code) = 32),
  -- The link ends when the page changes hands.
  workspace_id TEXT NOT NULL,
  made_by TEXT NOT NULL CHECK (length(made_by) BETWEEN 1 AND 200),
  made_at TEXT NOT NULL,
  ends_at TEXT NOT NULL
);
