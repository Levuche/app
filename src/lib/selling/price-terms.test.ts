// How a price is paid (#357): fixed, or pay what you want between a least
// and a most. Every amount here is made up.
// Run with `node --test --experimental-strip-types src/lib/selling/price-terms.test.ts`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  amountFits,
  amountTyped,
  buyAmount,
  cardFor,
  FREE_CLAIMS,
  modeOf,
  PAY_WHAT_YOU_WANT,
  priceTerms,
  priceWords,
  readLivePrice,
  typedAmount,
} from './price-terms.ts';

const WORDS = {
  payWhatYouWant: (least: string) => `PWYW from ${least}`,
  free: 'Free',
  from: (least: string) => `From ${least}`,
  aMonth: (price: string) => `${price} a month`,
};
const PWYW = readLivePrice({
  id: 'p2',
  currency: 'usd',
  mode: 'pwyw',
  minimum: 500,
  suggested: 900,
  maximum: 5000,
});

test("Buildbase's prices are read by mode", () => {
  assert.deepEqual(
    readLivePrice({ id: 'p1', currency: 'usd', mode: 'fixed', amount: 1200 }),
    { id: 'p1', currency: 'usd', amount: 1200 }
  );
  assert.deepEqual(PWYW, {
    id: 'p2',
    currency: 'usd',
    amount: null,
    mode: 'pwyw',
    minimum: 500,
    suggested: 900,
    maximum: 5000,
  });
  assert.deepEqual(readLivePrice({ id: 'p3', currency: 'usd', mode: 'free' }), {
    id: 'p3',
    currency: 'usd',
    amount: null,
    mode: 'free',
  });
  // Not a whole amount of minor units: no amount.
  assert.equal(
    readLivePrice({ id: 'p', currency: 'usd', mode: 'fixed', amount: 1.5 })
      .amount,
    null
  );
  assert.equal(readLivePrice(null).id, '');
});

test('a page sells a fixed price above 0; a free price is a free claim (#365)', () => {
  assert.deepEqual(priceTerms({ id: 'p', currency: 'usd', amount: 1200 }), {
    priceMode: 'fixed',
    amount: 1200,
    minimum: null,
    suggested: null,
    maximum: null,
  });
  assert.equal(priceTerms({ id: 'p', currency: 'usd', amount: 0 }), null);
  assert.equal(priceTerms({ id: 'p', currency: 'usd', amount: null }), null);
  const free = {
    id: 'p',
    currency: 'usd',
    amount: null,
    mode: 'free' as const,
  };
  assert.deepEqual(priceTerms(free), {
    priceMode: 'free',
    amount: 0,
    minimum: null,
    suggested: null,
    maximum: null,
  });
  assert.equal(FREE_CLAIMS, true);
  // Switched off, a free price is one no page can sell.
  assert.equal(priceTerms(free, true, false), null);
  assert.equal(priceTerms({ id: '', currency: 'usd', amount: 1200 }), null);
});

test('a free claim reads as Free, takes only 0, and has no amount box', () => {
  const card = {
    ...priceTerms({ id: 'p', currency: 'usd', amount: null, mode: 'free' })!,
    currency: 'usd',
  };
  assert.equal(priceWords(card, WORDS), 'Free');
  assert.equal(amountFits(card, 0), 'fits');
  assert.equal(amountFits(card, 1), 'too-high');
  assert.equal(buyAmount(card), undefined);
  // A press kept as fixed at 0 (storedMode) reads back as a free claim.
  assert.equal(modeOf({ priceMode: 'fixed', amount: 0 }), 'free');
  assert.equal(modeOf({ amount: 0 }), 'free');
  assert.equal(modeOf({ priceMode: 'fixed', amount: 1 }), 'fixed');
  assert.equal(modeOf({ priceMode: 'pwyw', amount: 0 }), 'pwyw');
});

test('pages sell pay what you want since the buy page’s amount box', () => {
  assert.equal(PAY_WHAT_YOU_WANT, true);
  assert.equal(priceTerms(PWYW)?.priceMode, 'pwyw');
  // Switched off, such a price is one a page can't sell.
  assert.equal(priceTerms(PWYW, false), null);
});

test('the buy page’s amount box has the least, most and suggested amount', () => {
  const card = { ...priceTerms(PWYW)!, currency: 'usd' };
  assert.deepEqual(buyAmount(card), {
    currencyLabel: 'USD',
    decimals: 2,
    minimumText: '$5',
    maximumText: '$50',
    min: '5.00',
    max: '50.00',
    suggested: '9.00',
  });
  // What the buyer typed comes back as they typed it.
  assert.equal(buyAmount(card, '3,5')?.value, '3,5');
  // No most, no suggested amount: it starts at the least.
  assert.deepEqual(buyAmount({ ...card, maximum: null, suggested: null }), {
    currencyLabel: 'USD',
    decimals: 2,
    minimumText: '$5',
    min: '5.00',
    suggested: '5.00',
  });
  // Yen has no decimals.
  assert.deepEqual(
    buyAmount({
      ...card,
      currency: 'jpy',
      minimum: 500,
      amount: 500,
      suggested: 1000,
      maximum: null,
    }),
    {
      currencyLabel: 'JPY',
      decimals: 0,
      minimumText: '¥500',
      min: '500',
      suggested: '1000',
    }
  );
  // A fixed price, or none, has no box.
  assert.equal(buyAmount({ amount: 900, currency: 'usd' }), undefined);
  assert.equal(buyAmount(null), undefined);
});

test('pay what you want needs a least above 0 and a sensible range', () => {
  assert.deepEqual(priceTerms(PWYW, true), {
    priceMode: 'pwyw',
    amount: 500,
    minimum: 500,
    suggested: 900,
    maximum: 5000,
  });
  const with_ = (change: object) => priceTerms({ ...PWYW, ...change }, true);
  assert.equal(with_({ minimum: 0 }), null);
  assert.equal(with_({ minimum: null }), null);
  assert.equal(with_({ maximum: 400 }), null);
  assert.equal(with_({ suggested: 400 }), null);
  assert.equal(with_({ suggested: 6000 }), null);
  assert.deepEqual(with_({ maximum: null, suggested: null }), {
    priceMode: 'pwyw',
    amount: 500,
    minimum: 500,
    suggested: null,
    maximum: null,
  });
});

test('the card keeps the terms and a lower-case currency', () => {
  const card = cardFor(
    { id: 'i1', typeKey: 'download' },
    'default',
    { ...PWYW, currency: 'USD' },
    priceTerms(PWYW, true)!
  );
  assert.equal(card.currency, 'usd');
  assert.equal(card.priceMode, 'pwyw');
  assert.equal(card.minimum, 500);
  assert.equal(card.maximum, 5000);
});

test('a price in words', () => {
  assert.equal(priceWords({ amount: 1200, currency: 'usd' }, WORDS), '$12');
  assert.equal(
    priceWords({ ...priceTerms(PWYW, true)!, currency: 'usd' }, WORDS),
    'PWYW from $5'
  );
  assert.equal(priceWords(null, WORDS), '');
});

test('what a buyer types is read in minor units, or not at all', () => {
  assert.equal(typedAmount('12', 'usd'), 1200);
  assert.equal(typedAmount('12.5', 'usd'), 1250);
  assert.equal(typedAmount('12,50', 'eur'), 1250);
  assert.equal(typedAmount(' $ 7.05 ', 'usd'), 705);
  assert.equal(typedAmount('₹100', 'inr'), 10000);
  assert.equal(typedAmount('1500', 'jpy'), 1500);
  assert.equal(typedAmount('1500.5', 'jpy'), null);
  assert.equal(typedAmount('12.505', 'usd'), null);
  assert.equal(typedAmount('-5', 'usd'), null);
  assert.equal(typedAmount('1e3', 'usd'), null);
  assert.equal(typedAmount('', 'usd'), null);
  assert.equal(typedAmount('123456789', 'usd'), null);
  assert.equal(typedAmount(null, 'usd'), null);
  assert.equal(amountTyped(1250, 'usd'), '12.50');
  assert.equal(amountTyped(1500, 'jpy'), '1500');
  // Shown with no decimals by Intl, charged in hundredths (#1216).
  assert.equal(typedAmount('5000', 'cop'), 500000);
  assert.equal(amountTyped(500000, 'cop'), '5000.00');
  assert.equal(
    priceWords({ amount: 500000, currency: 'cop' }, WORDS),
    'COP\u00a05,000'
  );
});

test("a buyer's amount fits between the least and the most", () => {
  const card = { ...priceTerms(PWYW, true)!, currency: 'usd' };
  assert.equal(amountFits(card, 500), 'fits');
  assert.equal(amountFits(card, 5000), 'fits');
  assert.equal(amountFits(card, 499), 'too-low');
  assert.equal(amountFits(card, 5001), 'too-high');
  assert.equal(amountFits({ ...card, maximum: null }, 10 ** 7), 'fits');
  // A fixed price takes its own amount only.
  assert.equal(amountFits({ amount: 1200 }, 1200), 'fits');
  assert.equal(amountFits({ amount: 1200 }, 1100), 'too-low');
  assert.equal(amountFits({ amount: 1200 }, 1300), 'too-high');
});
