-- Short links a creator makes under their own address (#30), such as
-- maya.levuche.page/go/spring, for bios, videos and print. A visitor goes
-- straight on to the target, with the tracking tags added; each visit adds
-- one to clicks. They aren't part of a version: a change works at once,
-- while the page is live (src/lib/short-links.ts, sites/src/serve.ts).
CREATE TABLE short_links (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- The part after /go/: small letters, digits and dashes.
  name TEXT NOT NULL
    CHECK (name NOT GLOB '*[^a-z0-9-]*' AND length(name) BETWEEN 1 AND 40),
  -- A full https address that @levuche/ui's isSafeHref passes.
  target TEXT NOT NULL CHECK (target LIKE 'https://%'),
  -- Tracking tags added to the target as utm_source, utm_medium and
  -- utm_campaign. Empty when the creator leaves one out.
  source TEXT NOT NULL DEFAULT '',
  medium TEXT NOT NULL DEFAULT '',
  campaign TEXT NOT NULL DEFAULT '',
  clicks INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX short_links_by_name ON short_links (site_id, name);
