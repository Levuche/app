// The sale card's pure parts (#189): what a section's product makes, its
// state, and whether a press matches the card as the server works it out.
// Run with `node --test src/lib/selling/sale-card.test.ts`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveItem } from './gates.ts';
import {
  cardOf,
  feePercentWords,
  pressHolds,
  readShown,
  saleCardState,
  type SaleCardShown,
  sellFollowing,
} from './sale-card.ts';

const ITEM: LiveItem = {
  id: '000000000000000000000001',
  title: 'Test pack',
  typeKey: 'download',
  seller: { type: 'workspace', id: 'ws1' },
  variants: [
    {
      id: 'default',
      prices: [
        { id: 'usd-1200', currency: 'USD', amount: 1200 },
        { id: 'free', currency: 'usd', amount: null },
      ],
    },
  ],
};
const SELL = {
  itemId: ITEM.id,
  variantId: 'default',
  priceId: 'usd-1200',
};
const HASH = 'a'.repeat(64);
const FIXED = {
  priceMode: 'fixed',
  minimum: null,
  suggested: null,
  maximum: null,
} as const;

test('a section’s product makes its card, in lower-case currency', () => {
  assert.deepEqual(cardOf(SELL, ITEM), {
    ...SELL,
    amount: 1200,
    currency: 'usd',
    typeKey: 'download',
    ...FIXED,
  });
});

test('after a price change the card shows the variant’s price now', () => {
  assert.deepEqual(cardOf({ ...SELL, priceId: 'usd-900' }, ITEM), {
    ...SELL,
    amount: 1200,
    currency: 'usd',
    typeKey: 'download',
    ...FIXED,
  });
});

test('another variant, no paid price or a gone item make none', () => {
  assert.equal(cardOf({ ...SELL, variantId: 'big' }, ITEM), null);
  const freeOnly: LiveItem = {
    ...ITEM,
    variants: ITEM.variants.map((variant) => ({
      ...variant,
      prices: variant.prices.filter((one) => !one.amount),
    })),
  };
  assert.equal(cardOf(SELL, freeOnly), null);
  assert.equal(cardOf(SELL, null), null);
  assert.equal(cardOf({ ...SELL, itemId: 'other' }, ITEM), null);
});

test('the fee percent reads as the rule’s basis points', () => {
  assert.equal(feePercentWords({ percentBps: 500 }), '5');
  assert.equal(feePercentWords({ percentBps: 450 }), '4.5');
  assert.equal(feePercentWords(null), '0');
});

test('a card is ready, confirmed or stale by its latest press', () => {
  const now = cardOf(SELL, ITEM)!;
  assert.equal(saleCardState(null, now), 'ready');
  assert.equal(saleCardState(now, now), 'confirmed');
  assert.equal(saleCardState({ ...now, amount: 900 }, now), 'stale');
  assert.equal(saleCardState({ ...now, typeKey: 'course' }, now), 'stale');
});

// A sold price that changes is retired by Buildbase, and a new one takes
// its place (#1444). The card follows the new price, but the publish
// checks and the buy page go by the price the section names.
test('a card whose section still names a retired price is stale, press or not', () => {
  const retired = { ...SELL, priceId: 'usd-900' };
  const now = cardOf(retired, ITEM)!;
  assert.equal(now.priceId, 'usd-1200');
  // Pressed at the new price, and the section not moved to it yet.
  assert.equal(saleCardState(now, now, retired), 'stale');
  assert.equal(saleCardState(null, now, retired), 'ready');
  // Once the section names the card's price, the press holds.
  assert.equal(saleCardState(now, now, SELL), 'confirmed');
});

test('a press moves the section to the price its card sells', () => {
  const now = cardOf(SELL, ITEM)!;
  assert.deepEqual(sellFollowing({ ...SELL, priceId: 'usd-900' }, now), SELL);
  // Already there, or another product or option: nothing to move.
  assert.equal(sellFollowing(SELL, now), null);
  assert.equal(sellFollowing({ ...SELL, itemId: 'other' }, now), null);
  assert.equal(sellFollowing({ ...SELL, variantId: 'big' }, now), null);
});

test('a press holds only for the card, fee and terms it showed', () => {
  const shown: SaleCardShown = {
    card: cardOf(SELL, ITEM)!,
    feeRuleHash: HASH,
    termsVersion: 'v1',
  };
  assert.equal(pressHolds(shown, shown), true);
  assert.equal(
    pressHolds(shown, { ...shown, card: { ...shown.card, amount: 1300 } }),
    false
  );
  assert.equal(
    pressHolds(shown, { ...shown, feeRuleHash: 'b'.repeat(64) }),
    false
  );
  assert.equal(pressHolds(shown, { ...shown, termsVersion: 'v2' }), false);
});

test('a press’s body is read strictly', () => {
  const body = {
    card: { ...SELL, amount: 1200, currency: 'USD', typeKey: 'download' },
    feeRuleHash: HASH,
    termsVersion: 'v1',
  };
  assert.equal(readShown(body)?.card.currency, 'usd');
  assert.equal(readShown({ ...body, feeRuleHash: 'nope' }), null);
  assert.equal(
    readShown({ ...body, card: { ...body.card, amount: 12.5 } }),
    null
  );
  assert.equal(
    readShown({ ...body, card: { ...body.card, itemId: '../x' } }),
    null
  );
  assert.equal(readShown({ ...body, termsVersion: '' }), null);
  assert.equal(readShown(null), null);
});

test('the card’s Seller terms link opens the section for what it sells', async () => {
  const { sellerTermsHref } = await import('./decisions.ts');
  const site = 'https://dev.levuche.com';
  assert.equal(
    sellerTermsHref(site, 'download'),
    `${site}/seller-terms#downloads`
  );
  // A kind levuche.com has no section for yet: the top of the terms.
  assert.equal(sellerTermsHref(site, 'course'), `${site}/seller-terms`);
  assert.equal(sellerTermsHref(site, 'toString'), `${site}/seller-terms`);
  assert.equal(sellerTermsHref(site), `${site}/seller-terms`);
  // A free download opens the free downloads section (#365).
  assert.equal(
    sellerTermsHref(site, 'download', 'free'),
    `${site}/seller-terms#free`
  );
});

test('a Free download’s card is its free price, at 0, and reads back (#365)', () => {
  const gift: LiveItem = {
    ...ITEM,
    variants: [
      {
        id: 'default',
        prices: [
          { id: 'usd-1200', currency: 'usd', amount: 1200 },
          { id: 'gift', currency: 'usd', amount: null, mode: 'free' },
        ],
      },
    ],
  };
  const sell = { ...SELL, priceId: 'gift' };
  assert.deepEqual(cardOf(sell, gift, ['free']), {
    ...sell,
    amount: 0,
    currency: 'usd',
    typeKey: 'download',
    ...FIXED,
    priceMode: 'free',
  });
  // A paid section never makes a card from a free price (it reads the
  // variant's paid price, so the press reads as stale), nor a Free download
  // from a paid one.
  assert.equal(cardOf(sell, gift)?.priceMode, 'fixed');
  assert.equal(cardOf(SELL, ITEM, ['free']), null);

  const body = {
    card: {
      ...sell,
      amount: 0,
      currency: 'usd',
      typeKey: 'download',
      priceMode: 'free',
    },
    feeRuleHash: HASH,
    termsVersion: 'v1',
  };
  assert.equal(readShown(body)?.card.priceMode, 'free');
  assert.equal(
    readShown({ ...body, card: { ...body.card, amount: 100 } }),
    null
  );
});
