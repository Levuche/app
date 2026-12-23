// What /buy asks for a shipped product (#400): the options, how many and
// the country, and what each press may start. Every item, price and rate
// here is made up. Run with `node --test src/lib/selling/ship-buy.test.ts`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUYER_SELLING_WORDS } from '../selling-copy.ts';
import { readBuyItem } from './buy.ts';
import type { SaleCard } from './current.ts';
import {
  allSoldOut,
  canShip,
  checkShipPress,
  LABEL_AXIS,
  NOTHING_PICKED,
  readShipPick,
  type ShipFacts,
  type ShipPick,
  shipView,
  seenHref,
} from './ship-buy.ts';
import { choicesOf, choicesText, readRates, type Shipping } from './shipped.ts';

const WORDS = BUYER_SELLING_WORDS.checkout.ship;
const NAMES: Record<string, string> = {
  US: 'United States',
  CA: 'Canada',
  AU: 'Australia',
  DE: 'Germany',
};

type Raw = Record<string, unknown>;
const size = (
  id: string,
  values: Record<string, string>,
  amount: number,
  more: Raw = {}
): Raw => ({
  id,
  label: id,
  optionValues: values,
  prices: [{ id: `p-${id}`, currency: 'usd', mode: 'fixed', amount }],
  stock: { mode: 'counted', available: 5 },
  quantity: { min: 1, max: 4 },
  ...more,
});
const axis = (id: string, name: string, values: Record<string, string>) => ({
  id,
  name,
  values: Object.entries(values).map(([key, label]) => ({ id: key, label })),
});

const SHIRT: Raw = {
  _id: '000000000000000000000001',
  title: 'Test shirt',
  typeKey: 'physical',
  status: 'published',
  seller: {
    id: '0000000000000000000000aa',
    subject: { type: 'workspace', id: 'ws1' },
    displayName: 'Ana',
  },
  options: [axis('size', 'Size', { s: 'Small', l: 'Large' })],
  variants: [
    size('small', { size: 's' }, 2100),
    size('large', { size: 'l' }, 2500),
  ],
};

const rates = (...given: Raw[]): Shipping => ({
  countries: ['US', 'CA', 'AU'],
  packagingGrams: 0,
  rates: readRates({
    docs: given.map((one, at) => ({
      id: `r${at}`,
      name: 'Post',
      amount: 500,
      currency: 'usd',
      countries: ['US', 'CA'],
      basis: 'flat',
      ...one,
    })),
  })!,
});

function facts(
  item: Raw = SHIRT,
  over: Partial<ShipFacts> & { confirmed?: Raw } = {}
): ShipFacts {
  const { confirmed = item, ...rest } = over;
  const { live, buy } = readBuyItem(item, 'small')!;
  const choices = choicesText(
    choicesOf(readBuyItem(confirmed, 'small')!.live, 'usd')
  );
  const sale: SaleCard = {
    itemId: live.id,
    variantId: 'small',
    priceId: 'p-small',
    amount: 2100,
    currency: 'usd',
    typeKey: 'physical',
    choices,
  };
  return {
    live,
    ship: buy.ship!,
    sale,
    shipping: rates({}),
    buyerCountries: buy.buyerCountries,
    here: 'US',
    ...rest,
  };
}
const pick = (over: Partial<ShipPick> = {}): ShipPick => ({
  ...NOTHING_PICKED,
  options: { size: 'l' },
  country: 'US',
  ...over,
});
const draw = (
  given: ShipFacts,
  picked: ShipPick = NOTHING_PICKED,
  problem = {}
) => shipView(given, picked, WORDS, (code) => NAMES[code] ?? code, problem);

test('a first visit: From the lowest, each size with its own price, the buyer’s country', () => {
  const view = draw(facts());
  assert.equal(view.priceLine, 'From $21');
  assert.equal(view.seen, null);
  assert.deepEqual(view.axes, [
    {
      name: 'size',
      label: 'Size',
      values: [
        { value: 's', label: 'Small, $21' },
        { value: 'l', label: 'Large, $25' },
      ],
    },
  ]);
  assert.deepEqual(view.quantity, { min: 1, max: 4, value: 1 });
  assert.deepEqual(view.countries, [
    { code: 'CA', name: 'Canada' },
    { code: 'US', name: 'United States' },
  ]);
  assert.equal(view.country, 'US');
  assert.equal(view.line, 'Shipping from $5.');
  assert.equal(view.left, null);
  // Somewhere the rates don't reach: the buyer picks for themselves.
  assert.equal(draw(facts(SHIRT, { here: 'BR' })).country, null);
});

test('what’s picked: its price for that many, what’s left, and how it ships', () => {
  const shipping = rates(
    { name: 'Standard', minDays: 3, maxDays: 5 },
    { name: 'Express', amount: 1200, minDays: 1, maxDays: 1 }
  );
  const view = draw(facts(SHIRT, { shipping }), pick({ quantity: '2' }));
  assert.equal(view.priceLine, '$50 (2 × $25)');
  assert.equal(view.seen, 2500);
  assert.equal(view.left, 5);
  assert.equal(view.axes[0].selected, 'l');
  assert.equal(
    view.line,
    'Shipping: Standard $5, 3 to 5 business days; Express $12, 1 business day. You pick one when you pay.'
  );
  // Free over an amount, once the order reaches it.
  assert.equal(
    draw(
      facts(SHIRT, { shipping: rates({ freeOver: 5000 }) }),
      pick({ quantity: '2' })
    ).line,
    'Shipping: Post free.'
  );
});

test('a press starts the picked size at the price the creator confirmed', () => {
  assert.deepEqual(checkShipPress(facts(), pick({ quantity: '3' })), {
    order: {
      variantId: 'large',
      priceId: 'p-large',
      amount: 2500,
      quantity: 3,
      country: 'US',
    },
  });
  // No number box, or left empty: the least.
  const one = checkShipPress(facts(), pick());
  assert.equal('order' in one && one.order.quantity, 1);
});

test('a press with something missing or made up starts nothing and says what', () => {
  const wrong = (over: Partial<ShipPick>, given = facts()) => {
    const checked = checkShipPress(given, pick(over));
    assert.ok('invalid' in checked, JSON.stringify(checked));
    return checked;
  };
  assert.deepEqual(wrong({ options: {} }).invalid, { options: { size: true } });
  assert.deepEqual(wrong({ options: { size: 'xxl' } }).invalid, {
    options: { size: true },
  });
  for (const quantity of ['0', '5', '-1', '1.5', 'two', '99999'])
    assert.deepEqual(wrong({ quantity }).invalid, { quantity: true }, quantity);
  // No country, one no rate reaches, and one Levuche doesn't sell to.
  for (const country of [null, 'AU', 'DE', 'US,CA'])
    assert.deepEqual(wrong({ country }).invalid, { country: true });
  // More than are left.
  const two = {
    ...SHIRT,
    variants: [
      size('small', { size: 's' }, 2100),
      size('large', { size: 'l' }, 2500, {
        stock: { mode: 'counted', available: 2 },
      }),
    ],
  };
  assert.deepEqual(wrong({ quantity: '3' }, facts(two)).invalid, {
    quantity: true,
  });
  assert.equal(draw(facts(two), pick()).quantity?.max, 2);
});

test('a sold out size can’t be picked or bought, and the rest still can', () => {
  const gone = {
    ...SHIRT,
    variants: [
      size('small', { size: 's' }, 2100),
      size('large', { size: 'l' }, 2500, {
        stock: { mode: 'counted', available: 0 },
      }),
    ],
  };
  const given = facts(gone);
  assert.deepEqual(
    draw(given).axes[0].values.map((one) => Boolean(one.soldOut)),
    [false, true]
  );
  assert.deepEqual(checkShipPress(given, pick()), {
    invalid: {},
    note: 'sold-out',
  });
  assert.match(
    draw(given, pick(), { note: 'sold-out' }).line,
    /^That one is sold out\. Pick another\./
  );
  assert.equal(allSoldOut(given), false);
  assert.ok('order' in checkShipPress(given, pick({ options: { size: 's' } })));
  // Buildbase said it's gone, whatever this read says.
  assert.equal(
    draw(facts(SHIRT, { gone: 'large' }), pick()).axes[0].values[1].soldOut,
    true
  );
  assert.equal(
    allSoldOut(
      facts({
        ...SHIRT,
        variants: (gone.variants as Raw[]).map((one) => ({
          ...one,
          stock: { mode: 'counted', available: 0 },
        })),
      })
    ),
    true
  );
});

test('two options: a combination that isn’t sold, and a price seen before paying', () => {
  // Colour and size both change the price, so no list can carry it.
  const both: Raw = {
    ...SHIRT,
    options: [
      axis('size', 'Size', { s: 'Small', l: 'Large' }),
      axis('colour', 'Colour', { red: 'Red', blue: 'Blue' }),
    ],
    variants: [
      size('small', { size: 's', colour: 'red' }, 2100),
      size('b', { size: 's', colour: 'blue' }, 2300),
      size('c', { size: 'l', colour: 'red' }, 2600),
    ],
  };
  const given = facts(both);
  assert.deepEqual(
    draw(given).axes[0].values.map((one) => one.label),
    ['Small', 'Large']
  );
  assert.deepEqual(
    checkShipPress(given, pick({ options: { size: 'l', colour: 'blue' } })),
    { invalid: {}, note: 'combination' }
  );
  // Seen "From $21", picked a $26 one: drawn again with $26 first.
  const dear = pick({ options: { size: 'l', colour: 'red' } });
  assert.deepEqual(checkShipPress(given, dear), {
    invalid: {},
    note: 'new-price',
  });
  const again = draw(given, dear, { note: 'new-price' });
  assert.equal(again.priceLine, '$26');
  assert.equal(again.seen, 2600);
  assert.ok('order' in checkShipPress(given, { ...dear, seen: 2600 }));
  // A made-up price seen changes nothing about what's charged.
  assert.deepEqual(checkShipPress(given, { ...dear, seen: 1 }), {
    invalid: {},
    note: 'new-price',
  });
  // Only colour costs more: Colour says so, and no second look is needed.
  const colour: Raw = {
    ...both,
    variants: [
      size('small', { size: 's', colour: 'red' }, 2100),
      size('b', { size: 's', colour: 'blue' }, 2300),
      size('c', { size: 'l', colour: 'red' }, 2100),
    ],
  };
  assert.deepEqual(
    draw(facts(colour)).axes.map((one) => one.values.map((each) => each.label)),
    [
      ['Small', 'Large'],
      ['Red, $21', 'Blue, $23'],
    ]
  );
  assert.ok(
    'order' in
      checkShipPress(
        facts(colour),
        pick({ options: { size: 's', colour: 'blue' } })
      )
  );
});

test('a size the press never confirmed is not offered or sold', () => {
  const more = {
    ...SHIRT,
    options: [axis('size', 'Size', { s: 'Small', l: 'Large', x: 'Huge' })],
    variants: [...(SHIRT.variants as Raw[]), size('huge', { size: 'x' }, 9900)],
  };
  const given = facts(more, { confirmed: SHIRT });
  assert.deepEqual(
    draw(given).axes[0].values.map((one) => one.value),
    ['s', 'l']
  );
  assert.deepEqual(checkShipPress(given, pick({ options: { size: 'x' } })), {
    invalid: {},
    note: 'combination',
  });
});

test('one size, one price: nothing to pick but the country', () => {
  const print = {
    ...SHIRT,
    options: undefined,
    variants: [size('small', {}, 2100, { quantity: undefined })],
  };
  const view = draw(facts(print));
  assert.deepEqual(view.axes, []);
  assert.equal(view.quantity, null);
  assert.equal(view.priceLine, '$21');
  assert.ok('order' in checkShipPress(facts(print), pick({ options: {} })));
  // Sizes with a label each and no options become one list.
  const labels = {
    ...SHIRT,
    options: undefined,
    variants: [
      { ...size('small', {}, 2100), label: 'A4' },
      { ...size('a-very-long-variant-id', {}, 2100), label: 'A3' },
    ],
  };
  const list = draw(facts(labels)).axes;
  assert.deepEqual(list, [
    {
      name: LABEL_AXIS,
      label: WORDS.option,
      values: [
        { value: 'small', label: 'A4' },
        { value: 'n2', label: 'A3' },
      ],
    },
  ]);
  const second = checkShipPress(
    facts(labels),
    pick({ options: { [LABEL_AXIS]: 'n2' } })
  );
  assert.equal(
    'order' in second && second.order.variantId,
    'a-very-long-variant-id'
  );
});

test('nowhere to send it: no rate, or only countries the item keeps out', () => {
  assert.equal(canShip(facts()), true);
  assert.equal(canShip(facts(SHIRT, { shipping: rates() })), false);
  assert.equal(
    canShip(facts(SHIRT, { shipping: rates({ currency: 'cad' }) })),
    false
  );
  assert.equal(canShip(facts(SHIRT, { buyerCountries: ['AU'] })), false);
  const said = draw(facts(), pick(), { noShipping: true });
  assert.equal(said.noShipping, true);
});

test('the posted form reads as picks, and only the item’s own options', () => {
  const form = new FormData();
  form.set('option.size', 'l');
  form.set('option.other', 'x');
  form.set('quantity', ' 2 ');
  form.set('country', 'us');
  const { ship } = facts();
  assert.deepEqual(readShipPick(form, ship, '2500'), {
    options: { size: 'l' },
    quantity: '2',
    country: 'US',
    seen: 2500,
  });
  assert.deepEqual(readShipPick(new FormData(), ship, 'x'), NOTHING_PICKED);
});

test('the price drawn goes beside an affiliate’s code, not over it (app#1018)', () => {
  assert.equal(seenHref('/buy/a', '100'), '/buy/a?at=100');
  assert.equal(seenHref('/buy/a?ref=FAN10', '100'), '/buy/a?ref=FAN10&at=100');
});
