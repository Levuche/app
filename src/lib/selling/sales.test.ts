import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readSale,
  readSaleDetail,
  readSalesPage,
  salesPageOf,
} from './sales.ts';

const id = (n: number) => n.toString(16).padStart(24, '0');

/** A SaleView as workspaces.sales.list answers it; made up. */
const sale = (over: Record<string, unknown> = {}) => ({
  _id: id(1),
  checkout: 'complete',
  paymentStatus: 'paid',
  buyer: {
    type: 'guest',
    id: null,
    email: 'buyer@example.com',
    name: 'Test Buyer',
  },
  seller: {
    id: id(9),
    subject: { type: 'workspace', id: 'ws1' },
    displayName: 'Test seller',
  },
  currency: 'USD',
  total: 1200,
  refunded: 0,
  dispute: null,
  lines: [{ itemId: id(5), itemTitle: 'Test wallpapers' }],
  paidAt: '2026-12-08T04:00:00.000Z',
  createdAt: '2026-12-08T03:59:00.000Z',
  appFee: 48,
  sellerAmount: 1152,
  ...over,
});

test('a paid sale reads with what sold, to whom, for how much and when', () => {
  assert.deepEqual(readSale(sale()), {
    id: id(1),
    at: '2026-12-08T04:00:00.000Z',
    standing: 'paid',
    title: 'Test wallpapers',
    more: 0,
    buyer: { name: 'Test Buyer', email: 'buyer@example.com' },
    total: 1200,
    refunded: 0,
    currency: 'usd',
  });
});

test('refunds, disputes and more lines read as they stand', () => {
  assert.equal(
    readSale(sale({ paymentStatus: 'partially_refunded', refunded: 200 }))
      ?.standing,
    'partly-refunded'
  );
  assert.equal(
    readSale(sale({ paymentStatus: 'refunded', refunded: 1200 }))?.standing,
    'refunded'
  );
  assert.equal(
    readSale(sale({ dispute: { closedAt: null } }))?.standing,
    'disputed'
  );
  assert.equal(
    readSale(
      sale({
        lines: [
          { itemTitle: 'One' },
          { itemTitle: 'Two' },
          { itemTitle: 'Three' },
        ],
      })
    )?.more,
    2
  );
});

test('an order never paid is no sale, so its buyer is not listed', () => {
  assert.equal(
    readSale(sale({ checkout: 'open', paymentStatus: 'unpaid', paidAt: null })),
    null
  );
  assert.equal(
    readSale(
      sale({ checkout: 'expired', paymentStatus: 'unpaid', paidAt: null })
    ),
    null
  );
});

test('a buyer with no name or email reads as null, never as text', () => {
  const read = readSale(sale({ buyer: { type: 'guest', id: null } }));
  assert.deepEqual(read?.buyer, { name: null, email: null });
});

test('what is not a sale is left out', () => {
  assert.equal(readSale(null), null);
  assert.equal(readSale(sale({ _id: 'nope' })), null);
  assert.equal(readSale(sale({ currency: 'dollars' })), null);
  assert.equal(readSale(sale({ paidAt: 'soon', createdAt: 'soon' })), null);
});

test('a page keeps only the sales, with Buildbase’s paging', () => {
  const page = readSalesPage({
    docs: [
      sale(),
      sale({ _id: id(2), checkout: 'open', paymentStatus: 'unpaid' }),
      'junk',
    ],
    page: 2,
    hasNextPage: true,
    totalDocs: 103,
  });
  assert.deepEqual(
    page?.rows.map((row) => row.id),
    [id(1)]
  );
  assert.equal(page?.page, 2);
  assert.equal(page?.hasNextPage, true);
  assert.equal(page?.totalDocs, 103);
  assert.equal(readSalesPage({ nope: true }), null);
});

test('the page asked for is a whole number from 1 to 10,000', () => {
  assert.equal(salesPageOf(undefined), 1);
  assert.equal(salesPageOf('3'), 3);
  assert.equal(salesPageOf(['4', '5']), 4);
  assert.equal(salesPageOf('0'), 1);
  assert.equal(salesPageOf('2.5'), 1);
  assert.equal(salesPageOf('99999'), 1);
});

test('an order’s sheet reads its lines, money and what is left to refund (#1036)', () => {
  const detail = readSaleDetail(
    sale({
      paymentStatus: 'partially_refunded',
      refunded: 200,
      lines: [
        {
          lineKey: 'l1',
          itemTitle: 'Test wallpapers',
          variantLabel: 'Large',
          typeKey: 'download',
          quantity: 1,
          total: 1200,
          refunded: 200,
        },
      ],
      refunds: [
        { id: 'r1', amount: 200, createdAt: '2026-12-09T04:00:00.000Z' },
        { id: 'r2', amount: 0, createdAt: '2026-12-09T05:00:00.000Z' },
      ],
    })
  );
  assert.ok(detail);
  assert.equal(detail.standing, 'partly-refunded');
  assert.deepEqual(detail.lines, [
    {
      key: 'l1',
      title: 'Test wallpapers',
      variant: 'Large',
      typeKey: 'download',
      quantity: 1,
      total: 1200,
      refunded: 200,
    },
  ]);
  assert.equal(detail.appFee, 48);
  assert.equal(detail.sellerAmount, 1152);
  assert.equal(detail.refundable, 1000);
  assert.deepEqual(detail.refunds, [
    { at: '2026-12-09T04:00:00.000Z', amount: 200 },
  ]);
});

test('an order never paid has no sheet, and a refunded one has nothing left to refund', () => {
  assert.equal(
    readSaleDetail(sale({ paymentStatus: 'unpaid', checkout: 'open' })),
    null
  );
  assert.equal(
    readSaleDetail(sale({ paymentStatus: 'refunded', refunded: 1200 }))
      ?.refundable,
    0
  );
});
