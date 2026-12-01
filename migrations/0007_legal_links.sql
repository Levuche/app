-- A creator's own policies (#10): links to their Privacy policy, Terms,
-- Refund policy and Legal notice, as {"privacy": "https://…", …}, one key
-- per policy they link to (src/lib/legal.ts). Part of the draft: a publish
-- copies them into the version's snapshot, and the live page's footer lists
-- them before Levuche's own terms, privacy and cookie policy.
ALTER TABLE sites ADD COLUMN legal TEXT NOT NULL DEFAULT '{}'
  CHECK (json_valid(legal));
