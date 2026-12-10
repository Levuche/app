-- Keep each showcase share link so the team can copy it again (owner, 10
-- Dec 2026): links now work for 15 days, and making a new one every time
-- someone needs it was a chore. The token is kept next to its hash, and
-- only the Levuche team's screen (/staff/showcases) and its agent tools
-- read it. The hash stays the only thing a visit is checked against.
-- Links made before this migration have no token kept: the screen says
-- so, and a new link is one press away.

ALTER TABLE showcase_links ADD COLUMN token TEXT;
