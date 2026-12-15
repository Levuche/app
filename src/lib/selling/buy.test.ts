// The buy page's pure parts (#190): the address, the state a buyer sees,
// Buildbase's refusals and where a buyer may be sent to pay.
// Run with `node --test src/lib/selling/buy.test.ts`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowedCheckout,
  buyBlockId,
  buyerAmount,
  buyerOf,
  buyPath,
  buyState,
  checkoutHosts,
  checkoutRefusal,
  publishedSellingBlock,
  readBuyItem,
  soldHere,
} from './buy.ts';
import type { SaleCard } from './current.ts';
import type { LiveItem } from './gates.ts';

const ITEM: LiveItem = {
  id: '000000000000000000000001',
  title: 'Test product',
  typeKey: 'download',
  seller: { type: 'workspace', id: 'ws1' },
  variants: [
    { id: 'default', prices: [{ id: 'p1', currency: 'USD', amount: 1200 }] },
  ],
};
const SALE: SaleCard = {
  itemId: ITEM.id,
  variantId: 'default',
  priceId: 'p1',
  amount: 1200,
  currency: 'usd',
  typeKey: 'download',
};
const SECTION = {
  id: 'b1',
  type: 'featured-pack',
  props: { sell: { itemId: ITEM.id, variantId: 'default', priceId: 'p1' } },
};

test('the buy address takes one safe section id', () => {
  assert.equal(buyBlockId('buy/b1'), 'b1');
  assert.equal(buyBlockId('buy/a_B-9'), 'a_B-9');
  assert.equal(buyBlockId('buy'), null);
  assert.equal(buyBlockId('buy/b1/x'), null);
  assert.equal(buyBlockId('buy/b%201'), null);
  assert.equal(buyBlockId('about'), null);
  assert.equal(buyPath('http://localhost:3102/ana', 'b1'), '/ana/buy/b1');
  assert.equal(buyPath('https://ana.example/', 'b1'), '/buy/b1');
});

test('only a published selling section is for sale', () => {
  const pages = [
    { blocks: [{ id: 'h', type: 'hero' }, SECTION] },
    { blocks: [{ id: 'x', type: 'text' }] },
  ];
  assert.equal(publishedSellingBlock(pages, 'b1'), SECTION);
  assert.equal(publishedSellingBlock(pages, 'h'), null);
  assert.equal(publishedSellingBlock(pages, 'gone'), null);
});

test('the page is open only at the confirmed price', () => {
  const at = (over: Partial<Parameters<typeof buyState>[0]>) =>
    buyState({ open: true, sale: SALE, section: SECTION, item: ITEM, ...over });
  assert.equal(at({}), 'open');
  assert.equal(at({ open: false }), 'not-taking-orders');
  assert.equal(at({ sale: null }), 'not-on-sale');
  assert.equal(at({ section: null }), 'not-on-sale');
  assert.equal(at({ item: null }), 'not-on-sale');
  assert.equal(at({ sale: { ...SALE, amount: 900 } }), 'not-on-sale');
  assert.equal(at({ sale: { ...SALE, priceId: 'p2' } }), 'not-on-sale');
  assert.equal(at({ sale: { ...SALE, typeKey: 'course' } }), 'not-on-sale');
  const moved: LiveItem = {
    ...ITEM,
    variants: [
      { id: 'default', prices: [{ id: 'p1', currency: 'usd', amount: 1500 }] },
    ],
  };
  assert.equal(at({ item: moved }), 'not-on-sale');
  const other = {
    ...SECTION,
    props: { sell: { ...SECTION.props.sell, priceId: 'p2' } },
  };
  assert.equal(at({ section: other }), 'not-on-sale');
});

test('countries: none named sells everywhere, else the buyer must be in one', () => {
  assert.equal(soldHere([], null), true);
  assert.equal(soldHere(['US', 'CA'], 'ca'), true);
  assert.equal(soldHere(['US'], 'IN'), false);
  assert.equal(soldHere(['US'], null), false);
});

test("Buildbase's refusals become the buyer's state", () => {
  assert.equal(checkoutRefusal(409, 'OUT_OF_STOCK'), 'sold-out');
  assert.equal(checkoutRefusal(409, 'BUY_OWN_ITEM'), 'own-product');
  assert.equal(checkoutRefusal(404, 'ITEM_NOT_FOUND'), 'not-on-sale');
  for (const code of [
    'SELLER_CANNOT_SELL',
    'SELLING_UNAVAILABLE',
    'GUESTS_NOT_ALLOWED',
    'LIVE_SELLING_NOT_ALLOWED',
    'OWN_STORE_NOT_READY',
  ])
    assert.equal(checkoutRefusal(409, code), 'not-taking-orders', code);
  assert.equal(checkoutRefusal(429, 'GUEST_CHECKOUT_LIMITED'), 'busy');
  assert.equal(checkoutRefusal(429, 'TOO_MANY_OPEN_CHECKOUTS'), 'busy');
  assert.equal(checkoutRefusal(429, null), 'busy');
  const refused = (problems: { code?: string; path?: string }[]) =>
    checkoutRefusal(422, 'CHECKOUT_REFUSED', problems);
  assert.equal(refused([{ code: 'buyer_country_outside' }]), 'not-sold-here');
  assert.equal(refused([{ code: 'buyer_country_unknown' }]), 'not-sold-here');
  assert.equal(refused([{ code: 'tax_not_ready' }]), 'not-taking-orders');
  assert.equal(refused([{ code: 'invalid', path: 'email' }]), 'email');
  assert.equal(refused([]), 'not-on-sale');
  assert.equal(checkoutRefusal(400, null, [{ path: 'email' }]), 'email');
  assert.equal(
    checkoutRefusal(502, 'SELLING_UNAVAILABLE'),
    'not-taking-orders'
  );
  assert.equal(checkoutRefusal(500, null), 'failed');
});

test('a buyer is sent only to an allowed checkout host', () => {
  const hosts = checkoutHosts(' checkout.stripe.com, LOCALHOST ,bad/host,');
  assert.deepEqual(hosts, ['checkout.stripe.com', 'localhost']);
  assert.equal(
    allowedCheckout('https://checkout.stripe.com/c/pay/cs_1', hosts),
    'https://checkout.stripe.com/c/pay/cs_1'
  );
  assert.equal(
    allowedCheckout('http://localhost:3101/pay', hosts),
    'http://localhost:3101/pay'
  );
  assert.equal(allowedCheckout('http://checkout.stripe.com/x', hosts), null);
  assert.equal(allowedCheckout('https://evil.example/x', hosts), null);
  assert.equal(
    allowedCheckout('https://u:p@checkout.stripe.com/x', hosts),
    null
  );
  assert.equal(allowedCheckout('javascript:alert(1)', hosts), null);
  assert.equal(allowedCheckout(null, hosts), null);
  assert.equal(allowedCheckout('https://checkout.stripe.com/x', []), null);
});

test("the buyer's name and email are checked and trimmed", () => {
  const form = (name: string, email: string) => {
    const data = new FormData();
    data.set('name', name);
    data.set('email', email);
    return data;
  };
  assert.deepEqual(buyerOf(form(' Ana ', ' ana@example.com ')), {
    values: { name: 'Ana', email: 'ana@example.com' },
    invalid: {},
  });
  assert.deepEqual(buyerOf(form('', 'nope')).invalid, {
    name: true,
    email: true,
  });
  assert.equal(buyerOf(form('x'.repeat(101), 'a@b.co')).invalid.name, true);
  assert.deepEqual(buyerOf(new FormData()).invalid, {
    name: true,
    email: true,
  });
});

test("Buildbase's item is read for the buy page, stock and all", () => {
  const body = {
    _id: ITEM.id,
    title: 'Test product',
    summary: ' A short guide. ',
    typeKey: 'download',
    status: 'published',
    seller: { subject: { type: 'workspace', id: 'ws1' }, displayName: ' Ana ' },
    refundPolicy: 'Within 14 days.',
    buyerCountries: ['US', 'xx1', 3],
    variants: [
      {
        id: 'default',
        prices: [
          { id: 'p1', currency: 'usd', mode: 'fixed', amount: 1200 },
          {
            id: 'old',
            currency: 'usd',
            mode: 'fixed',
            amount: 900,
            retired: true,
          },
        ],
        stock: { mode: 'counted', available: 0 },
      },
    ],
  };
  const read = readBuyItem(body, 'default')!;
  assert.deepEqual(read.live.variants[0].prices, [
    { id: 'p1', currency: 'usd', amount: 1200 },
  ]);
  assert.deepEqual(read.buy, {
    title: 'Test product',
    summary: 'A short guide.',
    sellerName: 'Ana',
    refundPolicy: 'Within 14 days.',
    buyerCountries: ['US'],
    available: 0,
    soldOut: true,
  });
  assert.equal(readBuyItem({ ...body, status: 'draft' }, 'default'), null);
  assert.equal(readBuyItem({ nope: 1 }, 'default'), null);
  const unlimited = readBuyItem(
    {
      ...body,
      variants: [{ ...body.variants[0], stock: { mode: 'unlimited' } }],
    },
    'default'
  )!;
  assert.equal(unlimited.buy.soldOut, false);
});

test("the buyer's amount: the price, or their own for pay what you want", () => {
  const form = (amount?: string) => {
    const data = new FormData();
    if (amount !== undefined) data.set('amount', amount);
    return data;
  };
  // A fixed price is charged as confirmed, whatever the form says.
  assert.deepEqual(buyerAmount(form('1'), SALE), { amount: SALE.amount });
  const pwyw: SaleCard = {
    ...SALE,
    priceMode: 'pwyw',
    amount: 500,
    minimum: 500,
    suggested: 900,
    maximum: 5000,
  };
  assert.deepEqual(buyerAmount(form('9.50'), pwyw), { amount: 950 });
  assert.deepEqual(buyerAmount(form('5'), pwyw), { amount: 500 });
  assert.deepEqual(buyerAmount(form(), pwyw), { invalid: 'not-an-amount' });
  assert.deepEqual(buyerAmount(form('lots'), pwyw), {
    invalid: 'not-an-amount',
  });
  assert.deepEqual(buyerAmount(form('4.99'), pwyw), { invalid: 'too-low' });
  assert.deepEqual(buyerAmount(form('50.01'), pwyw), { invalid: 'too-high' });
});

test('a pay what you want press is open at its confirmed terms', () => {
  const item: LiveItem = {
    ...ITEM,
    variants: [
      {
        id: 'default',
        prices: [
          {
            id: 'p1',
            currency: 'USD',
            amount: null,
            mode: 'pwyw',
            minimum: 500,
            suggested: null,
            maximum: null,
          },
        ],
      },
    ],
  };
  const sale: SaleCard = {
    ...SALE,
    priceMode: 'pwyw',
    amount: 500,
    minimum: 500,
    suggested: null,
    maximum: null,
  };
  assert.equal(
    buyState({
      open: true,
      sale,
      section: SECTION,
      item,
    }),
    'open'
  );
});
