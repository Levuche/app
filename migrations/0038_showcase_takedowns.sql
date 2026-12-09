-- Who removed a showcase, and bringing one back (owner, 9 Dec 2026). A
-- team member checking their own share link could press Remove by mistake,
-- and nobody could undo it. Each removal is now a takedown row saying
-- whether a signed-in Levuche team member pressed it. Only a team
-- member's removal can be undone (for 10 minutes, by them) or restored by
-- the team; a removal by anyone else, who may be the creator, stays,
-- unless a Levuche admin overrides it with a written reason.
--
-- sites.showcase_removed_at stays the flag every read checks: it is set
-- while a takedown stands and cleared when one is undone or restored.
-- Buildbase user ids only: nothing else about the person.

CREATE TABLE showcase_takedowns (
  id TEXT PRIMARY KEY,
  -- No foreign key: a takedown keeps protecting its account even if the
  -- page's row is ever deleted.
  site_id TEXT NOT NULL,
  -- The account it was made for, '<platform>:<handle>' (sites.showcase_for).
  account TEXT NOT NULL,
  removed_at TEXT NOT NULL,
  -- 1 when the person who pressed Remove was signed in and on the team.
  by_team INTEGER NOT NULL DEFAULT 0 CHECK (by_team IN (0, 1)),
  -- Their Buildbase user id when signed in (team or not), else NULL.
  user_id TEXT,
  -- The showcase's end date before the removal, to bring it back as it was.
  ends_before TEXT,
  -- Undo (team removals only): the SHA-256 of a token kept in the
  -- remover's browser, and when it stops working.
  undo_hash TEXT CHECK (undo_hash IS NULL OR length(undo_hash) = 64),
  undo_until TEXT,
  -- Set once it no longer stands.
  cleared_at TEXT,
  cleared_how TEXT
    CHECK (cleared_how IS NULL OR cleared_how IN ('undo', 'restore', 'override')),
  cleared_by TEXT
);
CREATE INDEX showcase_takedowns_by_site ON showcase_takedowns (site_id, cleared_at);
CREATE INDEX showcase_takedowns_by_account ON showcase_takedowns (account, cleared_at);
CREATE UNIQUE INDEX showcase_takedowns_undo ON showcase_takedowns (undo_hash)
  WHERE undo_hash IS NOT NULL;

-- Every removal, undo, restore and override: who, when, the page and why.
-- Never updated or deleted by the app.
CREATE TABLE showcase_takedown_log (
  id TEXT PRIMARY KEY,
  takedown_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  account TEXT NOT NULL,
  action TEXT NOT NULL
    CHECK (action IN ('remove', 'undo', 'restore', 'override')),
  -- Buildbase user id, or NULL for someone not signed in.
  user_id TEXT,
  by_team INTEGER NOT NULL DEFAULT 0 CHECK (by_team IN (0, 1)),
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 500),
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX showcase_takedown_log_by_time ON showcase_takedown_log (at);
CREATE INDEX showcase_takedown_log_by_site ON showcase_takedown_log (site_id, at);

-- Removals made before this: nobody knows who pressed Remove, so they
-- count as not the team's and stay protected.
INSERT INTO showcase_takedowns (id, site_id, account, removed_at, by_team)
  SELECT lower(hex(randomblob(16))), id, showcase_for, showcase_removed_at, 0
  FROM sites
  WHERE showcase_removed_at IS NOT NULL AND showcase_for IS NOT NULL;
INSERT INTO showcase_takedown_log
  (id, takedown_id, site_id, account, action, by_team, reason, at)
  SELECT lower(hex(randomblob(16))), id, site_id, account, 'remove', 0,
  'Removed before who removed it was recorded', removed_at
  FROM showcase_takedowns;
