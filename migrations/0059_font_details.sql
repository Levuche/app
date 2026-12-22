-- What an uploaded font says about itself (app#1146), read from its own
-- tables by src/lib/font-meta.ts, and the creator's word that they may use
-- it on the web. Rows kept before this have none of it: their name, weight
-- and style live only in the site's theme, as before.
ALTER TABLE site_fonts ADD COLUMN family TEXT;
ALTER TABLE site_fonts ADD COLUMN weight_from INTEGER;
ALTER TABLE site_fonts ADD COLUMN weight_to INTEGER;
ALTER TABLE site_fonts ADD COLUMN italic INTEGER;
-- JSON lists: the variable axes ([{tag, min, default, max}]) and the
-- catalogue scripts it has letters for (["latin", "devanagari"]).
ALTER TABLE site_fonts ADD COLUMN axes TEXT;
ALTER TABLE site_fonts ADD COLUMN scripts TEXT;
-- Who ticked "I may use this font on the web", and when. Empty for a font
-- copied with a showcase, whose tick was given when it was first uploaded.
ALTER TABLE site_fonts ADD COLUMN licence_by TEXT;
ALTER TABLE site_fonts ADD COLUMN licence_at TEXT;
