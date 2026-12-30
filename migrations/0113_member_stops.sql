-- Memberships the creator or the Levuche team ended together (#386): a row
-- of `member_notices` of the kind `item-gone` or `taken-down`, whose `about`
-- is the membership's item or the site. This says who did it: their
-- Buildbase user id, never a name. Empty for every other row.
ALTER TABLE member_notices ADD COLUMN made_by TEXT;
