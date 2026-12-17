-- Which permanent showcase a page is a quick copy of, and who made it
-- (#1110): "Make a page like this" with ?quick=1 makes the copy at once,
-- and a second tap or a reload opens that same copy instead of making
-- another. Set once, by setCopiedFrom. No foreign key: a showcase that is
-- deleted later leaves the id behind, which finds nothing. copied_by is a
-- Buildbase user id, as elsewhere; never shown.
ALTER TABLE sites ADD COLUMN copied_from TEXT;
ALTER TABLE sites ADD COLUMN copied_by TEXT;
CREATE INDEX sites_copied ON sites (copied_by, copied_from) WHERE copied_by IS NOT NULL;
