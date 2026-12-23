-- Which page a page owner's own affiliate program is for (app#1018). The
-- program itself, its rate and its fans live in Buildbase, owned by the
-- page's workspace; a fan opens a link to join with only the program's id,
-- which names the seller and not the page. One row per program Buildbase
-- listed for the page's workspace, to someone who sees its sales, when they
-- opened the links to join: never an id a browser sent. So a link can't
-- show another creator's page beside a program that isn't theirs.
CREATE TABLE owner_programs (
  program_id TEXT PRIMARY KEY CHECK (
    length(program_id) = 24 AND program_id NOT GLOB '*[^a-f0-9]*'
  ),
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX owner_programs_site ON owner_programs (site_id);
