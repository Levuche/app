-- One claimer at a time (#566): starting to pay holds a showcase for that
-- person until held_until (CLAIM_HOLD_MINUTES), so a second person can't
-- pay for the same page meanwhile. Pressing Pay and claim again renews it.
ALTER TABLE showcase_claims ADD COLUMN held_until TEXT;
CREATE INDEX showcase_claims_held ON showcase_claims (site_id, status, held_until);
