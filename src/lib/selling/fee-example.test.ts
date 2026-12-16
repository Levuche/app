// The worked fee example on Start selling (#187), split by kit's feeSplit.
// Every rule, estimate and amount here is MADE UP. Run with `npm test`.
import '../../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const {
  EXAMPLE_SALE_DEFAULT,
  exampleSaleFor,
  feeExample,
  kitFeeRule,
  readFeeExample,
} = await import('./fee-example.ts');
const { feeSplitForNow } = await import('./fees.ts');

const SALE = { amountMinor: 4321, currency: 'usd' };
const RULE = { percentBps: 400, fixed: [], minimum: [], maximum: [] };
const ESTIMATE = { percentBps: 300, fixedMinor: 0, currency: 'usd' };

test('the example sale is read from the deploy setting', () => {
  assert.deepEqual(
    readFeeExample('{"amountMinor":4321,"currency":"USD"}'),
    SALE
  );
  for (const bad of [
    undefined,
    '',
    'not json',
    '{"amountMinor":0,"currency":"usd"}',
    '{"amountMinor":1.5,"currency":"usd"}',
    '{"amountMinor":100,"currency":"dollars"}',
  ])
    assert.equal(readFeeExample(bad), null, String(bad));
});

test("kit's split agrees with the app's own, line by line", () => {
  const example = feeExample(SALE, RULE, ESTIMATE);
  assert.ok(example);
  const own = feeSplitForNow(SALE.amountMinor, SALE.currency, RULE, ESTIMATE);
  assert.ok(own);
  assert.deepEqual(
    {
      buyerPays: example.split.buyerPays,
      fee: example.split.fee,
      stripeFee: example.split.stripeFee,
      creatorGets: example.split.creatorGets,
    },
    {
      buyerPays: own.buyerPays,
      fee: own.fee,
      stripeFee: own.stripeFee,
      creatorGets: own.creatorGets,
    }
  );
  assert.equal(example.percent, '4');
  assert.equal(
    feeExample(SALE, { ...RULE, percentBps: 450 }, ESTIMATE)?.percent,
    '4.5'
  );
});

test("a rule's fixed part and minimum count only in the sale's currency", () => {
  const rule = {
    percentBps: 100,
    fixed: [
      { currency: 'eur', amount: 7 },
      { currency: 'usd', amount: 5 },
    ],
    minimum: [{ currency: 'usd', amount: 90 }],
    maximum: [],
  };
  assert.deepEqual(kitFeeRule(rule, 'usd'), {
    percentBps: 100,
    fixedMinor: 5,
    minimumMinor: 90,
    currency: 'usd',
  });
  assert.equal(feeExample(SALE, rule, ESTIMATE)?.split.fee, 90);
  // No rule: no fee.
  assert.equal(feeExample(SALE, null, ESTIMATE)?.split.fee, 0);
});

test('no example rather than a wrong one', () => {
  assert.equal(feeExample(null, RULE, ESTIMATE), null);
  assert.equal(feeExample(SALE, undefined, ESTIMATE), null);
  assert.equal(feeExample(SALE, RULE, null), null);
  // A cap kit can't hold.
  assert.equal(
    feeExample(
      SALE,
      { ...RULE, maximum: [{ currency: 'usd', amount: 100 }] },
      ESTIMATE
    ),
    null
  );
  // Stripe's fixed part in another currency.
  assert.equal(
    feeExample(SALE, RULE, {
      percentBps: 300,
      fixedMinor: 30,
      currency: 'eur',
    }),
    null
  );
});

test('with no example set, Start selling still has a sale to show (production sets none)', () => {
  assert.deepEqual(exampleSaleFor(undefined), EXAMPLE_SALE_DEFAULT);
  assert.deepEqual(exampleSaleFor('{"amountMinor":-1}'), EXAMPLE_SALE_DEFAULT);
  assert.deepEqual(
    exampleSaleFor('{"amountMinor":4321,"currency":"USD"}'),
    SALE
  );
  assert.ok(feeExample(exampleSaleFor(undefined), RULE, ESTIMATE));
});
