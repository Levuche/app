// Levuche's fee from Buildbase's rule (fees.ts, #198): read, hashed and
// split, with no fee number in the app. Every rule and amount here is MADE
// UP for the tests, not Levuche's fee: the real rule is the owner's and
// lives only in Buildbase. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  feeRises,
  feeRuleHash,
  feeRuleText,
  feeSplitForNow,
  NO_FEE,
  parseFeeRule,
  readFeeRule,
  readStripeEstimate,
  STRIPE_ESTIMATE_DEFAULT,
  stripeEstimateFor,
} from './fees.ts';

/** MADE UP: a rule shaped as Buildbase answers one, not Levuche's fee. */
const MADE_UP_RULE = {
  percentBps: 777,
  fixed: [{ currency: 'USD', amount: 11 }],
  minimum: [{ currency: 'usd', amount: 33 }],
};
/** MADE UP: Stripe's estimate as the deploy's setting would hold one. */
const MADE_UP_ESTIMATE = JSON.stringify({
  percentBps: 222,
  fixedMinor: 22,
  currency: 'usd',
});

test('Buildbase’s rule is read, put in one order, and hashed the same way each time', async () => {
  const rule = readFeeRule(MADE_UP_RULE);
  assert.deepEqual(rule, {
    percentBps: 777,
    fixed: [{ currency: 'usd', amount: 11 }],
    minimum: [{ currency: 'usd', amount: 33 }],
    maximum: [],
  });
  // The same rule written another way has the same text and hash.
  const reordered = readFeeRule({
    minimum: [{ amount: 33, currency: 'usd' }],
    fixed: [{ amount: 11, currency: 'usd' }],
    percentBps: 777,
    maximum: [],
  });
  assert.equal(feeRuleText(reordered), feeRuleText(rule));
  assert.equal(await feeRuleHash(reordered), await feeRuleHash(rule));
  assert.match(await feeRuleHash(rule), /^[0-9a-f]{64}$/);
  // A different rule is a different version.
  assert.notEqual(
    await feeRuleHash(readFeeRule({ ...MADE_UP_RULE, percentBps: 778 })),
    await feeRuleHash(rule)
  );
  // No fee: Buildbase's null.
  assert.equal(readFeeRule(null), null);
  assert.equal(feeRuleText(null), feeRuleText(NO_FEE));
  // Kept text reads back; anything else is none.
  assert.deepEqual(parseFeeRule(feeRuleText(rule)), rule);
  assert.equal(parseFeeRule('not json'), null);
  assert.equal(parseFeeRule(null), null);
});

test('a rule that doesn’t read is refused, never guessed', () => {
  for (const bad of [
    {},
    { percentBps: -1 },
    { percentBps: 10_001 },
    { percentBps: 1.5 },
    { percentBps: 1, fixed: [{ currency: 'dollars', amount: 1 }] },
    { percentBps: 1, minimum: [{ currency: 'usd', amount: -1 }] },
    { percentBps: 1, maximum: 'none' },
    'a rule',
  ])
    assert.throws(() => readFeeRule(bad), TypeError, JSON.stringify(bad));
});

test('a sale splits into whole minor units that add up, from the rule given', () => {
  const rule = readFeeRule(MADE_UP_RULE);
  const estimate = readStripeEstimate(MADE_UP_ESTIMATE);
  // MADE UP amounts.
  for (const amount of [1, 100, 999, 4321, 123_457]) {
    const split = feeSplitForNow(amount, 'USD', rule, estimate);
    assert.ok(split, `${amount}`);
    assert.equal(split.currency, 'usd');
    assert.equal(
      split.fee + split.stripeFee + split.creatorGets,
      split.buyerPays
    );
    for (const part of [split.fee, split.stripeFee, split.creatorGets])
      assert.ok(Number.isInteger(part) && part >= 0, `${amount}: ${part}`);
  }
  // Worked by hand for one made-up amount and the made-up rules: 4321 ×
  // 777 bps = 335.7 → 336, plus 11 fixed = 347; Stripe 4321 × 222 bps =
  // 95.9 → 96, plus 22 = 118.
  assert.deepEqual(feeSplitForNow(4321, 'usd', rule, estimate), {
    currency: 'usd',
    buyerPays: 4321,
    fee: 347,
    stripeFee: 118,
    creatorGets: 3856,
  });
  // The minimum lifts a small fee, and the fee is never more than the sale.
  assert.equal(feeSplitForNow(100, 'usd', rule, estimate)?.fee, 33);
  assert.equal(feeSplitForNow(20, 'usd', rule, estimate)?.fee, 20);
  assert.equal(feeSplitForNow(20, 'usd', rule, estimate)?.creatorGets, 0);
  // A cap holds it down.
  const capped = readFeeRule({
    ...MADE_UP_RULE,
    maximum: [{ currency: 'usd', amount: 50 }],
  });
  assert.equal(feeSplitForNow(123_457, 'usd', capped, estimate)?.fee, 50);
  // A free claim takes nothing.
  assert.equal(feeSplitForNow(0, 'usd', rule, estimate)?.fee, 0);
  // No fee rule: only Stripe's estimate.
  assert.equal(feeSplitForNow(4321, 'usd', null, estimate)?.fee, 0);
});

test('without Stripe’s estimate, or in another currency, no amount is made up', () => {
  const rule = readFeeRule(MADE_UP_RULE);
  assert.equal(feeSplitForNow(4321, 'usd', rule, null), null);
  assert.equal(readStripeEstimate(undefined), null);
  assert.equal(readStripeEstimate('{"percentBps":"a lot"}'), null);
  assert.equal(readStripeEstimate('not json'), null);
  // The estimate's fixed part is in dollars: a euro sale can't use it.
  assert.equal(
    feeSplitForNow(4321, 'eur', rule, readStripeEstimate(MADE_UP_ESTIMATE)),
    null
  );
  assert.equal(
    feeSplitForNow(1.5, 'usd', rule, readStripeEstimate(MADE_UP_ESTIMATE)),
    null
  );
});

test('a fee rise is any part that can take more from a sale', () => {
  const rule = readFeeRule(MADE_UP_RULE);
  assert.equal(feeRises(rule, rule), false);
  assert.equal(
    feeRises(rule, readFeeRule({ ...MADE_UP_RULE, percentBps: 778 })),
    true
  );
  assert.equal(
    feeRises(rule, readFeeRule({ ...MADE_UP_RULE, percentBps: 1 })),
    false
  );
  assert.equal(
    feeRises(
      rule,
      readFeeRule({ ...MADE_UP_RULE, fixed: [{ currency: 'usd', amount: 12 }] })
    ),
    true
  );
  assert.equal(
    feeRises(rule, readFeeRule({ ...MADE_UP_RULE, minimum: [] })),
    false
  );
  assert.equal(feeRises(null, rule), true);
  assert.equal(feeRises(rule, null), false);
  // A cap raised or taken away lets the fee grow; a new cap doesn't.
  const capped = readFeeRule({
    ...MADE_UP_RULE,
    maximum: [{ currency: 'usd', amount: 50 }],
  });
  assert.equal(feeRises(capped, rule), true);
  assert.equal(feeRises(rule, capped), false);
});

test('with no estimate set, every screen uses the default (production sets none)', () => {
  assert.deepEqual(stripeEstimateFor(undefined), STRIPE_ESTIMATE_DEFAULT);
  assert.deepEqual(stripeEstimateFor('not json'), STRIPE_ESTIMATE_DEFAULT);
  // MADE UP: a deploy's own estimate still wins.
  assert.deepEqual(
    stripeEstimateFor('{"percentBps":123,"fixedMinor":4,"currency":"USD"}'),
    { percentBps: 123, fixedMinor: 4, currency: 'usd' }
  );
  const rule = readFeeRule(MADE_UP_RULE);
  assert.ok(feeSplitForNow(4321, 'usd', rule, stripeEstimateFor(undefined)));
});
