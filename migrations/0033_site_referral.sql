-- Which affiliate brought a new page (Levuche affiliate program): the
-- affiliate code the creator's browser kept from a ?ref= link when they
-- made the page, and when that link was followed. Set once, at Make a
-- page, never changed. Kept so referrals made before Buildbase pays
-- affiliates on add-on purchases can still be credited later. Never shown
-- to the creator or anyone else in the app; nothing about the buyer goes
-- to the affiliate from here.
ALTER TABLE sites ADD COLUMN referral_code TEXT;
ALTER TABLE sites ADD COLUMN referral_clicked_at TEXT;
