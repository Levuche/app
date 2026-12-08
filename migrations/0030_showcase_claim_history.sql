-- The team's showcase table (#564) lists claimed pages too, but a claim
-- clears the page's showcase columns. Keep on the claim the account it was
-- made for and the team member who made it, copied when the claim starts.
ALTER TABLE showcase_claims ADD COLUMN made_for TEXT;
ALTER TABLE showcase_claims ADD COLUMN made_by TEXT;
