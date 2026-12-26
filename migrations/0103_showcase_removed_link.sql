-- The share link a showcase was removed from, so the link can still say
-- what happened and bring the page back (26 Dec 2026). A removal deletes
-- the page's links, so a creator who opened theirs again met "Page not
-- found", as if something were broken.
--
-- Only the link code's SHA-256 is kept, as in showcase_links: the code
-- itself can't be read back from it. NULL on removals made before this,
-- whose links stay "Page not found".

ALTER TABLE showcase_takedowns ADD COLUMN link_hash TEXT
  CHECK (link_hash IS NULL OR length(link_hash) = 64);
-- Not unique: one link can be removed, brought back and removed again.
CREATE INDEX showcase_takedowns_by_link ON showcase_takedowns (link_hash)
  WHERE link_hash IS NOT NULL;
