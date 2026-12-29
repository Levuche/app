-- Summary emails to a page's team (src/lib/team-summaries.ts): what
-- teammates changed yesterday, and the page's week and month.

-- Someone who turned one off for a page. No row means they get it.
CREATE TABLE summary_stops (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 200),
  kind TEXT NOT NULL CHECK (kind IN ('edits', 'week', 'month')),
  PRIMARY KEY (site_id, user_id, kind)
);

-- A summary that was made, so it goes once: which page, which kind, and the
-- day, week or month it was about, by its first day. Cleared after two months.
CREATE TABLE summary_runs (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('edits', 'week', 'month')),
  period TEXT NOT NULL CHECK (
    period GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
  ),
  made_at TEXT NOT NULL,
  PRIMARY KEY (site_id, kind, period)
);
CREATE INDEX summary_runs_by_time ON summary_runs (made_at);
CREATE INDEX draft_saves_by_day ON draft_saves (saved_at);
