// Shipped products (#349): the prices a Put on sale press keeps, and the
// shipping options an order gets. The options are held to Buildbase's own
// function for them (`shippingForSeller` in its SDK), so Publish and the
// buy page never promise shipping its checkout then refuses. Every amount
// and id is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shippingForSeller } from '@buildbase/sdk';
import { madeUpRate } from '../../test/selling-gates.ts';
import type { LiveItem } from './gates.ts';
import { cardFor, priceTerms, priceWords } from './price-terms.ts';
import { readShown } from './sale-card.ts';
import { pageProduct, pickedPrice, productItem } from './products.ts';
import {
  choicesOf,
  choicesText,
  distinctPrices,
  priceSpan,
  rateReach,
  readChoices,
  readItemShipping,
  readRates,
  readTypeShipping,
  type Shipping,
  shippedVariant,
  shippingCheck,
  shippingOptions,
  stockTotal,
} from './shipped.ts';

const shirt = (over: Partial<LiveItem> = {}): LiveItem => ({
  id: 'shirt',
  title: 'Made-up shirt',
  typeKey: 'physical',
  seller: { type: 'workspace', id: 'w1' },
  ships: { countries: [], packagingGrams: 0 },
  variants: [
    {
      id: 'm',
      left: 3,
      prices: [{ id: 'pm', currency: 'usd', amount: 2100 }],
    },
    {
      id: 'l',
      left: 0,
      prices: [
        { id: 'pe', currency: 'eur', amount: 2000 },
        { id: 'pl', currency: 'usd', amount: 2500 },
      ],
    },
    // Priced in another currency only, or free: not for sale here.
    { id: 'x', prices: [{ id: 'px', currency: 'eur', amount: 999 }] },
    {
      id: 'f',
      prices: [{ id: 'pf', currency: 'usd', amount: null, mode: 'free' }],
    },
  ],
  ...over,
});
const SHIRT = 'l:pl:2500,m:pm:2100';
const words = {
  payWhatYouWant: (least: string) => `PWYW from ${least}`,
  free: 'Free',
  from: (least: string) => `From ${least}`,
  aMonth: (price: string) => `${price} a month`,
};

test('a press keeps every price sold in its currency, in any order', () => {
  const item = shirt();
  assert.equal(choicesText(choicesOf(item, 'USD')), SHIRT);
  item.variants.reverse();
  assert.equal(choicesText(choicesOf(item, 'usd')), SHIRT);
  assert.deepEqual(readChoices(SHIRT), [
    { variantId: 'l', priceId: 'pl', amount: 2500 },
    { variantId: 'm', priceId: 'pm', amount: 2100 },
  ]);
  for (const bad of ['', 'm:pm', 'm:pm:0', 'm:pm:-1', 'm:pm:2,', 'a b:p:1', 7])
    assert.equal(readChoices(bad), null, String(bad));
});

test('the price reads From the lowest only when sizes differ', () => {
  assert.deepEqual(priceSpan(SHIRT), { least: 2100, most: 2500 });
  assert.deepEqual(distinctPrices(`${SHIRT},s:ps:2100`), [2100, 2500]);
  const price = { amount: 2500, currency: 'usd' };
  assert.equal(priceWords({ ...price, choices: SHIRT }, words), 'From $21');
  assert.equal(
    priceWords({ ...price, choices: 'l:pl:2500,m:pm:2500' }, words),
    '$25'
  );
  assert.equal(priceWords({ ...price, choices: null }, words), '$25');
});

test('a picked shipped product and its card carry every price', () => {
  const item = shirt();
  const product = pageProduct(item, 'w1', ['physical']);
  assert.equal(product?.choices, SHIRT);
  assert.equal(product?.variantId, 'm');
  const sell = { itemId: 'shirt', variantId: 'm', priceId: 'pm' };
  assert.equal(pickedPrice({ sell }, item)?.choices, SHIRT);
  // Drawn from the picker's own list before the checks read the item.
  assert.equal(
    pickedPrice({ sell }, productItem(product!, 'w1'))?.choices,
    SHIRT
  );
  const [price] = item.variants[0].prices;
  const card = cardFor(item, 'm', price, priceTerms(price)!);
  assert.equal(card.choices, SHIRT);
  const shown = {
    card,
    feeRuleHash: 'a'.repeat(64),
    termsVersion: '1',
  };
  assert.equal(readShown(shown)?.card.choices, SHIRT);
  // A shipped card without its prices, or another kind with them, is refused.
  assert.equal(
    readShown({ ...shown, card: { ...card, choices: undefined } }),
    null
  );
  assert.equal(
    readShown({ ...shown, card: { ...card, typeKey: 'download' } }),
    null
  );
  assert.equal(readShown({ ...shown, card: { ...card, choices: 'x' } }), null);
});

test('something shipped never sells at pay what you want or free', () => {
  const [medium] = shirt().variants;
  for (const price of [
    { id: 'p', currency: 'usd', amount: null, mode: 'pwyw', minimum: 500 },
    { id: 'p', currency: 'usd', amount: null, mode: 'free' },
  ] as const)
    assert.equal(
      pageProduct(
        shirt({ variants: [{ ...medium, prices: [price] }] }),
        'w1',
        ['physical'],
        ['fixed', 'pwyw', 'free']
      ),
      null
    );
});

test('Buildbase’s answers read into rates, countries, weight and stock', () => {
  const [rate] =
    readRates({
      docs: [
        {
          id: 'r1',
          name: ' Standard ',
          amount: 321,
          currency: 'USD',
          countries: ['US', 'nope'],
          minDays: 3,
          maxDays: 7,
          freeOver: null,
          pickup: false,
        },
      ],
    }) ?? [];
  assert.deepEqual(rate, madeUpRate());
  assert.equal(readRates({}), null);
  assert.deepEqual(
    readTypeShipping({ definition: { shipping: { countries: ['US'] } } }),
    { countries: ['US'], packagingGrams: 0 }
  );
  assert.equal(readTypeShipping({ definition: {} }), null);
  assert.deepEqual(readItemShipping({}), { countries: [], packagingGrams: 0 });
  assert.deepEqual(
    shippedVariant({
      weightGrams: 200,
      stock: { mode: 'counted', available: 4 },
    }),
    { grams: 200, left: 4 }
  );
  assert.deepEqual(shippedVariant({ stock: { mode: 'none' } }), {});
  assert.equal(stockTotal(shirt()), null);
  assert.equal(stockTotal({ variants: shirt().variants.slice(0, 2) }), 3);
});

const shipping = (
  rates: Shipping['rates'],
  countries = ['US', 'CA', 'AU']
): Shipping => ({ countries, packagingGrams: 50, rates });

test('the options and countries are the ones Buildbase’s checkout gives', () => {
  const cases: { rates: Shipping['rates']; own?: string[] }[] = [
    { rates: [madeUpRate()] },
    // Two rates side by side; a country only one covers drops out.
    {
      rates: [
        madeUpRate({ countries: ['US', 'CA'] }),
        madeUpRate({ id: 'r2', name: 'Express', amount: 999 }),
      ],
    },
    // One for home and one for abroad share no country.
    {
      rates: [
        madeUpRate(),
        madeUpRate({ id: 'r2', name: 'Abroad', countries: ['CA', 'AU'] }),
      ],
    },
    { rates: [madeUpRate({ freeOver: 5000 })] },
    { rates: [madeUpRate({ perItem: 100 })] },
    {
      rates: [
        madeUpRate({
          basis: 'items',
          brackets: [
            { upTo: 1, amount: 300 },
            { upTo: null, amount: 700 },
          ],
        }),
      ],
    },
    {
      rates: [
        madeUpRate({
          basis: 'weight',
          brackets: [
            { upTo: 300, amount: 300 },
            { upTo: null, amount: 700 },
          ],
        }),
      ],
    },
    {
      rates: [
        madeUpRate({
          basis: 'subtotal',
          brackets: [
            { upTo: 4000, amount: 400 },
            { upTo: null, amount: 0 },
          ],
        }),
      ],
    },
    { rates: [madeUpRate({ countries: ['GB'] })] },
    { rates: [madeUpRate({ countries: ['US', 'CA'] })], own: ['CA'] },
    { rates: [madeUpRate({ pickup: true })] },
  ];
  for (const { rates, own = [] } of cases)
    for (const quantity of [1, 2, 3])
      for (const grams of [null, 250]) {
        const given = shipping(rates);
        const mine = shippingOptions(
          given,
          { countries: own, packagingGrams: 0 },
          { currency: 'usd', amount: 2100, quantity, grams }
        );
        const packaging = own.length ? 0 : 50;
        const theirs = shippingForSeller(
          rates.map(({ fallback, ...one }) => {
            void fallback;
            return one;
          }),
          [
            {
              rules: { countries: own.length ? own : given.countries },
              quantity,
              net: 2100 * quantity,
              grams: grams === null ? null : (grams + packaging) * quantity,
            },
          ],
          'usd'
        );
        const at = JSON.stringify({ rates, own, quantity, grams });
        assert.ok(theirs.ships, at);
        if ('problem' in theirs) {
          assert.deepEqual(
            mine,
            {
              problem:
                theirs.problem.code === 'shipping_weight_missing'
                  ? 'no-weight'
                  : 'no-rate',
            },
            at
          );
          continue;
        }
        assert.ok('options' in mine, at);
        assert.deepEqual(mine.countries, theirs.countries, at);
        assert.deepEqual(
          mine.options,
          theirs.options.map((one) => ({
            rateId: one.rateId,
            name: one.name,
            amount: one.amount,
            minDays: one.minDays,
            maxDays: one.maxDays,
          })),
          at
        );
      }
});

test('no rate in the currency is a problem, where Buildbase ships for nothing', () => {
  const eur = shipping([madeUpRate({ currency: 'eur' })]);
  const order = { currency: 'usd', amount: 2100, quantity: 1, grams: null };
  assert.deepEqual(
    shippingOptions(eur, { countries: [], packagingGrams: 0 }, order),
    { problem: 'no-rate' }
  );
});

test('every size must be sendable, and the cheapest way is named', () => {
  const rates = [
    madeUpRate({ countries: ['US', 'CA'], freeOver: 2500 }),
    madeUpRate({ id: 'r2', name: 'Express', amount: 999 }),
  ];
  assert.deepEqual(shippingCheck(shipping(rates), shirt(), 'usd'), {
    ok: { cheapest: 0, countries: ['US'] },
  });
  // One size with no weight stops a rate by weight.
  const heavy = madeUpRate({
    basis: 'weight',
    brackets: [{ upTo: null, amount: 500 }],
  });
  const item = shirt();
  item.variants[0].grams = 200;
  assert.deepEqual(shippingCheck(shipping([heavy]), item, 'usd'), {
    problem: 'no-weight',
  });
  item.variants[1].grams = 220;
  assert.deepEqual(shippingCheck(shipping([heavy]), item, 'usd'), {
    ok: { cheapest: 500, countries: ['US'] },
  });
});

test('the Shipping screen says where each currency’s rates reach', () => {
  assert.deepEqual(rateReach(shipping([])), []);
  assert.deepEqual(
    rateReach(
      shipping([
        madeUpRate({ countries: ['US', 'CA'] }),
        madeUpRate({ id: 'r2', countries: ['CA', 'AU'] }),
        madeUpRate({ id: 'r3', currency: 'eur', countries: ['US'] }),
        madeUpRate({ id: 'r4', currency: 'eur', countries: ['CA'] }),
      ])
    ),
    [
      { currency: 'usd', countries: ['CA'] },
      { currency: 'eur', countries: [] },
    ]
  );
});

test('a type that ships where Levuche’s pages don’t sell ships nothing (#400)', () => {
  const type = (countries: string[]) =>
    readTypeShipping({ definition: { shipping: { countries } } });
  assert.deepEqual(type(['US', 'CA'])?.countries, ['US', 'CA']);
  // The address is typed on the payment page, which would take one there.
  for (const blocked of ['DE', 'GB', 'MC', 'IN', 'BR', 'MX'])
    assert.equal(type(['US', blocked]), null, blocked);
});
