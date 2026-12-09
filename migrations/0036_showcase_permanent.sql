-- Permanent showcases (owner, 9 Dec 2026): a showcase the Levuche team
-- keeps as an example, linked from levuche.com/showcases. It never ends,
-- its share links never end, and nobody can claim or remove it from a
-- share link while it's permanent; the team turns it off on
-- /staff/showcases (or make_showcase) to let it end or be claimed again.
-- 1 for permanent, 0 for an ordinary showcase (and every other page).
ALTER TABLE sites ADD COLUMN showcase_permanent INTEGER NOT NULL DEFAULT 0
  CHECK (showcase_permanent IN (0, 1));
