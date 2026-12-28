-- Discount codes (#263). The codes themselves are Buildbase's; this is only
-- until when the page has one that works, so its buy pages ask for a code
-- while there is one and stay plain otherwise. NULL: none. Kept in step by
-- Selling > Discount codes (src/lib/selling/codes.ts, codesUntil).
ALTER TABLE sites ADD COLUMN codes_until TEXT;
