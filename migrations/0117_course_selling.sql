-- Selling courses. A Put on sale press of a Course section keeps what else
-- its card showed (tiers, how long access lasts, refunds), as one JSON text,
-- as 0080 and 0107 did for custom work and memberships. NULL for anything
-- else. No buyer's details are in it.
ALTER TABLE sale_confirmations ADD COLUMN course TEXT
  CHECK (course IS NULL OR length(course) BETWEEN 2 AND 20000);

-- A switch of its own for courses, flipped with no deploy: off, no course
-- is sold; people who have one keep it. The two tables knew only selling's
-- switch, and SQLite can't widen a CHECK, so they are made again. From here
-- on a new switch needs no migration: the code names them (switches.ts).
CREATE TABLE ops_flags_new (
  name TEXT PRIMARY KEY CHECK (
    length(name) BETWEEN 1 AND 40 AND name NOT GLOB '*[^a-z_]*'
  ),
  value INTEGER NOT NULL CHECK (value IN (0, 1)),
  -- The Buildbase user who last flipped it; NULL for a seeded row.
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO ops_flags_new (name, value, updated_by, updated_at)
  SELECT name, value, updated_by, updated_at FROM ops_flags;
DROP TABLE ops_flags;
ALTER TABLE ops_flags_new RENAME TO ops_flags;
-- Starts off, as selling did.
INSERT INTO ops_flags (name, value) VALUES ('courses', 0);

CREATE TABLE selling_switches_new (
  id TEXT PRIMARY KEY,
  -- The page, or NULL for a switch of the whole of Levuche.
  site_id TEXT REFERENCES sites (id),
  switch TEXT NOT NULL CHECK (
    switch = 'sites.selling_allowed'
    OR (switch GLOB 'ops_flags.[a-z]*' AND length(switch) <= 50)
  ),
  value INTEGER NOT NULL CHECK (value IN (0, 1)),
  actor TEXT NOT NULL CHECK (length(actor) BETWEEN 1 AND 100),
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((switch = 'sites.selling_allowed') = (site_id IS NOT NULL))
);
-- In the order they were written: the list shows ties by row number.
INSERT INTO selling_switches_new (id, site_id, switch, value, actor, at)
  SELECT id, site_id, switch, value, actor, at FROM selling_switches
  ORDER BY rowid;
DROP TABLE selling_switches;
ALTER TABLE selling_switches_new RENAME TO selling_switches;
CREATE INDEX selling_switches_by_time ON selling_switches (at);
CREATE TRIGGER selling_switches_no_update BEFORE UPDATE ON selling_switches
BEGIN
  SELECT RAISE(ABORT, 'selling_switches are insert-only');
END;
CREATE TRIGGER selling_switches_no_delete BEFORE DELETE ON selling_switches
BEGIN
  SELECT RAISE(ABORT, 'selling_switches are insert-only');
END;
