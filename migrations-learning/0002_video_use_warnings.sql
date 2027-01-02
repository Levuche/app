-- Each warning about video use that was sent, so it's sent once: a page's at
-- 80% and at 100% of its limits, and the team's about the bill. It takes the
-- place of video_use_months.warned_at, which holds one a month and is no
-- longer written.
CREATE TABLE video_use_warnings (
  -- A page's id, or 'team'.
  about TEXT NOT NULL,
  month TEXT NOT NULL CHECK (length(month) = 7),
  -- What it warned of: stored-80, watched-100, dollars-500.
  level TEXT NOT NULL CHECK (length(level) BETWEEN 1 AND 40),
  at TEXT NOT NULL,
  PRIMARY KEY (about, month, level)
) WITHOUT ROWID;
