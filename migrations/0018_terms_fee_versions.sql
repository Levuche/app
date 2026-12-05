-- New Seller terms or fee version, agreed once per page (#198): a consent
-- also keeps the fee rule the creator was shown when they agreed, so the
-- Home card can show what each live section got before a change and what
-- it gets after. fee_rule is Buildbase's rule as the app read it at the
-- time (src/lib/selling/fees.ts, feeRuleText), fee_rule_hash its sha256:
-- data read from Buildbase at run time, never a number written in code.
-- Both NULL on a consent recorded before this, or when no rule was shown.
-- consents stays insert-only (the triggers in 0017 still abort any UPDATE
-- or DELETE); adding columns changes no row.
ALTER TABLE consents ADD COLUMN fee_rule_hash TEXT CHECK (
  fee_rule_hash IS NULL OR (
    length(fee_rule_hash) = 64 AND fee_rule_hash NOT GLOB '*[^0-9a-f]*'
  )
);
ALTER TABLE consents ADD COLUMN fee_rule TEXT CHECK (
  fee_rule IS NULL OR (length(fee_rule) <= 2000 AND json_valid(fee_rule))
);
