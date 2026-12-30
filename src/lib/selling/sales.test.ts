import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readSale,
  readSaleDetail,
  readSalesPage,
  paymentRefunds,
  refundSteps,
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
      ships: false,
      options: [],
    },
  ]);
  assert.equal(detail.refundable, 1000);
  assert.deepEqual(detail.refunds, [
    { at: '2026-12-09T04:00:00.000Z', amount: 200, failed: false },
  ]);
});

test('a refund that failed says so, and the order can be refunded again', () => {
  const at = '2026-12-28T16:25:29.262Z';
  const refund = (id: string, status: string) => ({
    id,
    amount: 1200,
    status,
    createdAt: at,
  });
  const failed = readSaleDetail(
    sale({
      paymentStatus: 'paid',
      refunded: 0,
      refunds: [refund('r1', 'failed')],
    })
  );
  assert.ok(failed);
  assert.deepEqual(failed.refunds, [{ at, amount: 1200, failed: true }]);
  assert.equal(failed.refundable, 1200);
  const again = readSaleDetail(
    sale({
      paymentStatus: 'refunded',
      refunded: 1200,
      refunds: [
        refund('r1', 'canceled'),
        refund('r2', 'succeeded'),
        refund('r3', 'pending'),
      ],
    })
  );
  assert.deepEqual(
    again?.refunds.map((one) => one.failed),
    [true, false, false]
  );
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

/**
 * A service paid in two parts (#395), as Buildbase answers one order: the
 * deposit, then the rest. Every amount and id is made up.
 */
const inParts = (over: Record<string, unknown> = {}) =>
  sale({
    total: 4200,
    partPlan: { kind: 'deposit' },
    parts: [
      { index: 0, amount: 2100, status: 'paid' },
      { index: 1, amount: 2100, status: 'paid' },
    ],
    payments: [
      { id: id(21), kind: 'deposit', amount: 2100, refunded: 0 },
      { id: id(22), kind: 'balance', amount: 2100, refunded: 0 },
    ],
    ...over,
  });

test('an order paid in parts is refunded one payment at a time', () => {
  // Buildbase refuses a refund that names no payment once an order is in
  // parts, so "Refund $42" from the Orders sheet asked for nothing it could
  // give. Each payment still to go back is its own refund, oldest first.
  const both = readSaleDetail(inParts());
  assert.ok(both);
  assert.equal(both.inParts, true);
  assert.equal(both.refundable, 4200);
  assert.deepEqual(both.payments, [
    { id: id(21), kind: 'deposit', at: '', amount: 2100, refunded: 0 },
    { id: id(22), kind: 'balance', at: '', amount: 2100, refunded: 0 },
  ]);
  assert.deepEqual(refundSteps(both), [
    { paymentId: id(21) },
    { paymentId: id(22) },
  ]);

  // A second press goes on with what is left: the deposit went back.
  const half = readSaleDetail(
    inParts({
      paymentStatus: 'partially_refunded',
      refunded: 2100,
      payments: [
        { id: id(21), kind: 'deposit', amount: 2100, refunded: 2100 },
        { id: id(22), kind: 'balance', amount: 2100, refunded: 0 },
      ],
    })
  );
  assert.ok(half);
  assert.deepEqual(refundSteps(half), [{ paymentId: id(22) }]);

  // Only the deposit paid so far: that one payment, by name.
  const deposit = readSaleDetail(
    inParts({
      parts: [
        { index: 0, amount: 2100, status: 'paid' },
        { index: 1, amount: 2100, status: 'due' },
      ],
      payments: [{ id: id(21), kind: 'deposit', amount: 2100, refunded: 0 }],
    })
  );
  assert.ok(deposit);
  assert.equal(deposit.refundable, 2100);
  assert.deepEqual(refundSteps(deposit), [{ paymentId: id(21) }]);

  // The list leaves payments out: nothing to ask for until the order is
  // read on its own, never a refund that names no payment.
  const listed = readSaleDetail(inParts({ payments: undefined }));
  assert.ok(listed);
  assert.equal(listed.inParts, true);
  assert.deepEqual(listed.payments, []);
  assert.deepEqual(refundSteps(listed), []);
  // A payment with an id that isn't one is never named.
  assert.deepEqual(
    readSaleDetail(
      inParts({ payments: [{ id: 'not-an-id', amount: 2100, refunded: 0 }] })
    )?.payments,
    []
  );
});

test('the fee and what the seller keeps are of what came in (#1482)', () => {
  const parts = (rest: string) => [
    { index: 0, amount: 2100, status: 'paid' },
    { index: 1, amount: 2100, status: rest },
  ];
  // Declined before the rest was paid: half the price came in, and went back.
  const declined = readSaleDetail(
    inParts({
      paymentStatus: 'refunded',
      refunded: 2100,
      parts: parts('canceled'),
      appFee: 210,
      sellerAmount: 3990,
      refunds: [{ amount: 2100, appFeeReturned: 105, status: 'succeeded' }],
    })
  );
  assert.ok(declined);
  assert.equal(declined.total, 4200);
  assert.equal(declined.paid, 2100);
  assert.equal(declined.appFee, 0);
  assert.equal(declined.sellerAmount, 0);
  assert.equal(declined.refundable, 0);

  // A deposit whose rest is still to come reads the same way; an odd cent of
  // the fee never makes the two add up to more than was paid.
  const deposit = readSaleDetail(
    inParts({
      paymentStatus: 'partially_paid',
      parts: parts('due'),
      appFee: 211,
      sellerAmount: 3989,
    })
  );
  assert.ok(deposit);
  assert.equal(deposit.appFee + deposit.sellerAmount, 2100);
  assert.equal(deposit.appFee, 105);

  // Paid in full, Buildbase's own figures stand.
  const whole = readSaleDetail(inParts({ appFee: 210, sellerAmount: 3990 }));
  assert.ok(whole);
  assert.equal(whole.paid, 4200);
  assert.equal(whole.appFee, 210);
  assert.equal(whole.sellerAmount, 3990);
});

test('the fee and what the seller keeps are what refunds left', () => {
  const kept = (over: Record<string, unknown>) => {
    const detail = readSaleDetail(sale(over));
    assert.ok(detail);
    return [detail.appFee, detail.sellerAmount];
  };
  const refund = (amount: number, appFeeReturned: number, status: string) => ({
    amount,
    appFeeReturned,
    status,
  });
  assert.deepEqual(kept({}), [48, 1152]);
  // All of it back, the fee with it: neither keeps anything.
  assert.deepEqual(
    kept({
      paymentStatus: 'refunded',
      refunded: 1200,
      refunds: [refund(1200, 48, 'succeeded')],
    }),
    [0, 0]
  );
  // A part back, in two goes: the two are what is left of the price.
  assert.deepEqual(
    kept({
      paymentStatus: 'partially_refunded',
      refunded: 500,
      refunds: [refund(200, 8, 'succeeded'), refund(300, 12, 'pending')],
    }),
    [28, 672]
  );
  // A refund that failed gave nothing back.
  assert.deepEqual(kept({ refunds: [refund(1200, 48, 'failed')] }), [48, 1152]);
  // The fee kept: the seller pays all of the refund and is out by the fee.
  assert.deepEqual(
    kept({
      paymentStatus: 'refunded',
      refunded: 1200,
      refunds: [refund(1200, 0, 'succeeded')],
    }),
    [48, -48]
  );
  // The fee given back in Stripe's dashboard counts once, never twice.
  for (const returned of [0, 48])
    assert.deepEqual(
      kept({
        paymentStatus: 'refunded',
        refunded: 1200,
        refunds: [refund(1200, returned, 'succeeded')],
        appFeeRefunded: 48,
      }),
      [0, 0]
    );
});

test('an order paid at once is one refund of what is left', () => {
  const whole = readSaleDetail(sale());
  assert.ok(whole);
  assert.equal(whole.inParts, false);
  assert.deepEqual(refundSteps(whole), [{}]);
  // Reading its one payment doesn't change that.
  const read = readSaleDetail(
    sale({
      payments: [{ id: id(31), kind: 'full', amount: 1200, refunded: 0 }],
    })
  );
  assert.ok(read);
  assert.deepEqual(refundSteps(read), [{}]);
});

test('of a membership, the latest month goes back, never the first', () => {
  const member = (payments?: object[], more = {}) => {
    const detail = readSaleDetail(
      sale({
        subscriptionId: id(9),
        ...(payments ? { payments } : {}),
        ...more,
      })
    );
    assert.ok(detail);
    return detail;
  };
  const pay = (n: number, kind: string, month: number, more = {}) => ({
    id: id(n),
    kind,
    amount: 1200,
    refunded: 0,
    paidAt: `2027-0${month}-05T00:00:00.000Z`,
    ...more,
  });
  const three = [
    pay(31, 'full', 1),
    pay(32, 'renewal', 2),
    pay(33, 'renewal', 3),
  ];
  const now = member(three);
  assert.deepEqual(refundSteps(now), [{ paymentId: id(33) }]);
  assert.equal(now.refundable, 1200);
  // A move's price goes back with its month, and before it: the month's own
  // refund ends the membership. One from an older month stays.
  const moved = member([
    ...three,
    pay(34, 'change', 1, { amount: 200, paidAt: '2027-01-20T00:00:00.000Z' }),
    pay(35, 'change', 4, { amount: 300 }),
  ]);
  assert.deepEqual(refundSteps(moved), [
    { paymentId: id(35) },
    { paymentId: id(33) },
  ]);
  assert.equal(moved.refundable, 1500);
  // Each can go back on its own (#386), and says what that does.
  assert.deepEqual(
    paymentRefunds(moved).map(({ id: one, left, ends }) => [one, left, ends]),
    [
      [id(31), 1200, 'first'],
      [id(32), 1200, 'no'],
      [id(33), 1200, 'latest'],
      [id(34), 200, 'no'],
      [id(35), 300, 'no'],
    ]
  );
  // With one payment, Refund is that already; with the latest given back,
  // the older ones still can.
  assert.deepEqual(paymentRefunds(member([three[0]])), []);
  assert.deepEqual(
    paymentRefunds(
      member([
        three[0],
        { ...three[1], refunded: 200 },
        { ...three[2], refunded: 1200 },
      ])
    ).map(({ id: one, left }) => [one, left]),
    [
      [id(31), 1200],
      [id(32), 1000],
    ]
  );
  assert.deepEqual(paymentRefunds({ ...moved, renews: false }), []);
  // Refunded already, or never paid as in a free trial: nothing to give.
  const back = member([three[0], { ...three[1], refunded: 1200 }], {
    refunded: 1200,
  });
  assert.deepEqual([back.refundable, refundSteps(back)], [0, []]);
  assert.deepEqual(refundSteps(member([])), []);
  // The first payment given back leaves the seller none of it; a later one's
  // refund, which names it, takes nothing from the first.
  const given = (paymentId: string | null) => {
    const { appFee, sellerAmount } = member(undefined, {
      refunded: 1200,
      refunds: [
        { amount: 1200, appFeeReturned: 48, status: 'succeeded', paymentId },
      ],
      appFeeRefunded: 48,
    });
    return [appFee, sellerAmount];
  };
  assert.deepEqual(given(null), [0, 0]);
  assert.deepEqual(given(id(33)), [48, 1152]);
  // The list has no payments: nothing is refunded until they're read.
  const listed = member();
  assert.deepEqual(
    [
      listed.renews,
      listed.paymentsRead,
      listed.refundable,
      refundSteps(listed),
    ],
    [true, false, 0, []]
  );
});

/** A shirt sold and posted, as the list answers it; made up. */
const shirt = (over: Record<string, unknown> = {}, fulfilment = 'due') =>
  sale({
    total: 2600,
    shipping: 500,
    shippingRate: { name: 'Standard', amount: 500 },
    shippingAddress: {
      name: 'Test Buyer',
      line1: '12 Made Up Street',
      line2: null,
      city: 'Testville',
      state: 'ON',
      postalCode: 'A1A 1A1',
      country: 'CA',
    },
    lines: [
      {
        lineKey: '1',
        itemTitle: 'Test shirt',
        quantity: 1,
        subtotal: 2100,
        total: 2600,
        refunded: 0,
        ships: true,
        fulfilment,
        options: [{ axisName: 'Size', valueLabel: 'Large' }],
      },
    ],
    ...over,
  });

test('a line reads its price before a discount code, as Money takes it off (#263)', () => {
  const line = { itemTitle: 'Test wallpapers', subtotal: 1200 };
  const coupon = { code: 'x', discount: 300 };
  const read = (over: object) =>
    readSaleDetail(sale({ total: 900, coupon, lines: [{ ...line, ...over }] }))
      ?.lines[0]?.total;
  assert.equal(read({ discount: 300, total: 900 }), 1200);
  assert.equal(read({ discount: 300, total: 1400, ships: true }), 1200);
  assert.equal(read({ total: 1200 }), 1200);
});

test('an order that ships reads its address, its rate and what was picked (#401)', () => {
  const detail = readSaleDetail(shirt());
  assert.deepEqual(detail?.lines[0].options, ['Size: Large']);
  // Buildbase's line total holds the shipping: the line shows the shirt's.
  assert.equal(detail?.lines[0].total, 2100);
  assert.deepEqual(detail?.ship, {
    standing: 'to-ship',
    method: { name: 'Standard', amount: 500 },
    pickup: false,
    address: [
      'Test Buyer',
      '12 Made Up Street',
      'Testville, ON, A1A 1A1',
      'Canada',
    ],
    refused: false,
    held: false,
  });
  // A download ships nothing.
  assert.equal(readSaleDetail(sale())?.ship, null);
});

test('where an order that ships stands follows its lines, and only a paid one waits to be sent (#401)', () => {
  const standing = (given: unknown) => readSaleDetail(given)?.ship?.standing;
  assert.equal(standing(shirt({}, 'in_progress')), 'shipped');
  assert.equal(standing(shirt({}, 'fulfilled')), 'delivered');
  assert.equal(standing(shirt({}, 'returned')), 'closed');
  assert.equal(
    standing(shirt({ paymentStatus: 'partially_refunded', refunded: 100 })),
    'to-ship'
  );
  for (const over of [
    { paymentStatus: 'refunded', refunded: 2600 },
    { dispute: { closedAt: null } },
    { shippingRefused: true },
    { buyerCountryRefused: true },
  ])
    assert.equal(standing(shirt(over)), 'closed', JSON.stringify(over));
  assert.equal(
    readSaleDetail(shirt({ shippingAddressHeld: true }))?.ship?.held,
    true
  );
});
