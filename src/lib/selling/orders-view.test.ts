import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  shownStanding,
  buyerPaid,
  sellerGets,
  orderNumber,
  ordersCsv,
  ordersShown,
  orderTexts,
} from './orders-view.ts';
import type { SaleDetail, ShipStanding } from './sales.ts';

/** An order as the screen reads it; made up. */
const order = (n: number, over: Partial<SaleDetail> = {}): SaleDetail => ({
  id: `00000000000000000000000${n}`.slice(-24),
  at: `2026-12-0${n}T04:00:00.000Z`,
  standing: 'paid',
  title: `Product ${n}`,
  more: 0,
  buyer: { name: `Buyer ${n}`, email: `buyer${n}@example.com` },
  total: n * 100,
  refunded: 0,
  currency: 'usd',
  lines: [
    {
      key: 'l1',
      title: `Product ${n}`,
      variant: null,
      typeKey: 'download',
      quantity: 1,
      total: n * 100,
      refunded: 0,
      ships: false,
      options: [],
    },
  ],
  appFee: n * 4,
  sellerAmount: n * 96,
  paid: n * 100,
  refundable: n * 100,
  inParts: false,
  payments: [],
  renews: false,
  paymentsRead: false,
  seller: null,
  items: [],
  refunds: [],
  discount: null,
  shape: 'storefront',
  ship: null,
  ...over,
});

const STANDING: Record<string, string> = {
  paid: 'Paid',
  refunded: 'Refunded',
  'partly-refunded': 'Partly refunded',
};
const words = {
  standing: (standing: string) => STANDING[standing] ?? standing,
  money: (amount: number) => `$${(amount / 100).toFixed(2)}`,
  paidOf: (paid: string, total: string) => `${paid} of ${total}`,
  firstTime: (amount: string) => `${amount} the first time`,
};

const query = (over: Record<string, unknown> = {}) => ({
  q: '',
  state: '',
  page: 1,
  rest: {},
  ...over,
});

const orders = [
  order(1),
  order(2, {
    standing: 'refunded',
    refunded: 200,
    buyer: { name: null, email: 'zoe@example.com' },
  }),
  order(3, {
    title: 'Presets',
    lines: [
      {
        key: 'l',
        title: 'Presets',
        variant: 'Large',
        typeKey: 'download',
        quantity: 2,
        total: 300,
        refunded: 0,
        ships: false,
        options: [],
      },
    ],
  }),
];
const ids = (shown: { page: { rows: SaleDetail[] } }) =>
  shown.page.rows.map((one) => one.id.slice(-1));

test('an order is named by the end of its id, in capitals', () => {
  assert.equal(orderNumber('6b20e1f14a0032cfc004dda8'), 'C004DDA8');
});

test('an order is found by its buyer, email, number, product, money, status or day (#1065)', () => {
  const texts = orderTexts(orders[2], words).join(' ');
  for (const one of [
    'Buyer 3',
    'buyer3@example.com',
    'Presets',
    'Large',
    '$3.00',
    '$2.88',
    'Paid',
    '2026-12-03',
    '3 December 2026',
    orderNumber(orders[2].id),
  ])
    assert.ok(texts.includes(one), one);
  assert.deepEqual(ids(ordersShown(orders, query({ q: 'zoe@' }), words)), [
    '2',
  ]);
  assert.deepEqual(
    ids(ordersShown(orders, query({ q: 'large presets' }), words)),
    ['3']
  );
  assert.deepEqual(
    ids(ordersShown(orders, query({ q: 'december 2026 refunded' }), words)),
    ['2']
  );
  assert.deepEqual(ids(ordersShown(orders, query({ q: 'nobody' }), words)), []);
});

test('newest first, filtered by standing, counted from the search, and any column sorts', () => {
  assert.deepEqual(ids(ordersShown(orders, query(), words)), ['3', '2', '1']);
  const refunded = ordersShown(orders, query({ state: 'refunded' }), words);
  assert.deepEqual(ids(refunded), ['2']);
  assert.equal(refunded.counts[''], 3);
  assert.equal(refunded.counts.paid, 2);
  assert.equal(refunded.counts.refunded, 1);
  assert.equal(refunded.counts.disputed, 0);
  assert.equal(
    ordersShown(orders, query({ state: 'nonsense' }), words).state,
    ''
  );
  assert.deepEqual(
    ids(ordersShown(orders, query({ rest: { sort: 'amount' } }), words)),
    ['1', '2', '3']
  );
  // No name goes last, whichever way.
  assert.deepEqual(
    ids(ordersShown(orders, query({ rest: { sort: '-buyer' } }), words)),
    ['3', '1', '2']
  );
  assert.deepEqual(
    ids(ordersShown(orders, query({ rest: { sort: 'nonsense' } }), words)),
    ['3', '2', '1']
  );
});

test('orders are cut into pages, and every match is kept for the download', () => {
  const many = Array.from({ length: 9 }, (_, i) => order(i + 1));
  const shown = ordersShown(many, query({ page: 2 }), words, 4);
  assert.equal(shown.page.rows.length, 4);
  assert.equal(shown.page.page, 2);
  assert.equal(shown.page.pages, 3);
  assert.equal(shown.matched.length, 9);
});

test('the CSV has a row an order, with its lines, buyer and money', () => {
  const lines = ordersCsv([orders[2]], words)
    .replace(/^﻿/, '')
    .trim()
    .split(/\r?\n/);
  assert.match(lines[0], /^Order,Paid at \(UTC\),Products,Buyer,Email,Status,/);
  assert.equal(
    lines[1],
    `${orders[2].id},2026-12-03T04:00:00.000Z,"Presets, Large × 2",Buyer 3,buyer3@example.com,Paid,USD,$3.00,$0.00,$2.88,,`
  );
});

test('an order bought with a discount code downloads and is found by it (#263)', () => {
  const sold = order(5, { discount: { code: 'SUMMER', off: 125 } });
  const [head, row] = ordersCsv([sold], words).trim().split(/\r?\n/);
  assert.match(head, /,Discount code,Discount$/);
  assert.match(row, /,SUMMER,\$1\.25$/);
  assert.ok(orderTexts(sold, words).includes('SUMMER'));
  assert.ok(!orderTexts(order(5), words).includes('SUMMER'));
});

test('an order shows, sorts, downloads and is found by what came in (#1482)', () => {
  // A $9 service declined with only its deposit paid: $4.50 came in.
  const declined = order(9, {
    standing: 'refunded',
    paid: 450,
    refunded: 450,
    refundable: 0,
    inParts: true,
    appFee: 0,
    sellerAmount: 0,
  });
  assert.equal(buyerPaid(declined, words), '$4.50 of $9.00');
  assert.equal(buyerPaid(order(5), words), '$5.00');
  // A membership's order holds its first payment; nothing is left of one
  // given back.
  const member = order(5, { renews: true, sellerAmount: 475 });
  assert.equal(buyerPaid(member, words), '$5.00 the first time');
  assert.equal(sellerGets(member, words), '$4.75 the first time');
  assert.equal(sellerGets({ ...member, sellerAmount: 0 }, words), '$0.00');
  assert.match(ordersCsv([declined], words), /,\$4\.50,\$4\.50,\$0\.00/);
  assert.deepEqual(
    ids(
      ordersShown(
        [order(5), declined, order(4)],
        query({ rest: { sort: 'amount' } }),
        words
      )
    ),
    ['4', '9', '5']
  );
  // Found by either figure the row shows.
  for (const one of ['$4.50', '$9.00'])
    assert.ok(orderTexts(declined, words).includes(one), one);
});

test('orders that ship filter by what is left to send, and the CSV leaves the address out (#401)', () => {
  const ship = (n: number, standing: ShipStanding) =>
    order(n, {
      ship: {
        standing,
        method: { name: 'Post', amount: 500 },
        pickup: false,
        address: ['Test Buyer', '12 Made Up Street', 'Canada'],
        refused: false,
        held: false,
      },
    });
  const shirts = [
    ship(1, 'to-ship'),
    ship(2, 'shipped'),
    ship(3, 'delivered'),
    ship(4, 'closed'),
    order(5),
  ];
  const waiting = ordersShown(shirts, query({ state: 'to-ship' }), words);
  assert.deepEqual(ids(waiting), ['1']);
  assert.equal(waiting.state, 'to-ship');
  assert.deepEqual(
    [
      waiting.counts['to-ship'],
      waiting.counts.shipped,
      waiting.counts.delivered,
      waiting.counts.paid,
    ],
    [1, 1, 1, 5]
  );
  assert.doesNotMatch(ordersCsv(shirts, words), /Made Up Street/);
  assert.doesNotMatch(orderTexts(shirts[0], words).join(' '), /Made Up/);
});

test('a membership reads as joined, not paid, until something goes wrong (#346)', () => {
  const at = (renews: boolean, standing: 'paid' | 'refunded') =>
    shownStanding({ renews, standing });
  assert.equal(at(true, 'paid'), 'joined');
  assert.equal(at(true, 'refunded'), 'refunded');
  assert.equal(at(false, 'paid'), 'paid');
});
