-- Memberships on the sale card (#346). A Put on sale press of a Membership
-- section keeps what else its card showed: the tiers with their monthly and
-- yearly prices, what members get and the free trial, as one JSON text
-- (src/lib/selling/memberships.ts membershipText). NULL for anything else.
-- The live page and /buy draw from it, so buyers see what the creator
-- confirmed. No buyer's details are in it.
ALTER TABLE sale_confirmations ADD COLUMN membership TEXT
  CHECK (membership IS NULL OR length(membership) BETWEEN 2 AND 20000);
