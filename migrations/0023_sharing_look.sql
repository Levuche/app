-- The creator's own sharing look (C17): the picture shown when the site's
-- link is shared, the colour phones paint their browser's bar, and the
-- site's icon. NULL: as before, the picture drawn from the profile, no bar
-- colour, and Levuche's icon. Site-wide and part of the draft, so they go
-- live with the next publish (src/lib/sharing.ts, docs/SITES.md "Sharing
-- and search"). The pictures are addresses on https or uploaded here; the
-- colour is #rrggbb.
ALTER TABLE sites ADD COLUMN share_picture TEXT;
ALTER TABLE sites ADD COLUMN bar_color TEXT;
ALTER TABLE sites ADD COLUMN site_icon TEXT;
