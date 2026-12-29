import assert from 'node:assert/strict';
import test from 'node:test';
import { soldByName } from '@buildbase/sdk';
import {
  orderFileOf,
  hasInvoice,
  orderFilePath,
  orderInvoicePath,
  orderLinkOf,
  readOrderView,
  readSoldBy,
  soldByLine,
  standingOf,
  readOrderMembership,
} from './order.ts';

const ORDER = 'a'.repeat(24);
const GRANT = 'b'.repeat(24);
const FILE = 'c'.repeat(24);
const TOKEN = 'd'.repeat(32);

/** A guest order as Buildbase answers it, MADE UP. */
const order = (extra: Record<string, unknown> = {}) => ({
  _id: ORDER,
  checkout: 'complete',
  paymentStatus: 'paid',
  buyer: { type: 'guest', id: null, email: 'buyer@example.com', name: 'B' },
  seller: {
    id: 'e'.repeat(24),
    subject: { type: 'workspace', id: 'w1' },
    displayName: 'Made-up seller',
  },
  currency: 'USD',
  total: 1200,
  refunded: 0,
  dispute: null,
  lines: [{ itemId: 'item-1', itemTitle: 'Made-up wallpapers' }],
  holdings: [
    {
      _id: GRANT,
      kind: 'file',
      state: 'available',
      title: 'Files',
      content: {
        releases: [
          {
            version: '1',
            publishedAt: '2026-01-01T00:00:00Z',
            files: [{ _id: 'f'.repeat(24), name: 'old.zip' }],
          },
          {
            version: '2',
            publishedAt: '2026-02-01T00:00:00Z',
            files: [{ _id: FILE, name: 'wallpapers.zip' }],
          },
        ],
      },
    },
  ],
  ...extra,
});

test('a return or receipt link names one order and its token', () => {
  const at = (query: string) =>
    orderLinkOf(new URL(`https://mia.levuche.page/order${query}`));
  assert.deepEqual(at(`?order=${ORDER}&token=${TOKEN}`), {
    orderId: ORDER,
    token: TOKEN,
  });
  assert.equal(at(`?order=${ORDER}`), null);
  assert.equal(at(`?order=nope&token=${TOKEN}`), null);
  assert.equal(at(`?order=${ORDER}&token=a b`), null);
});

test('where an order stands: an open dispute first, then the money', () => {
  assert.equal(
    standingOf({ checkout: 'open', paymentStatus: 'unpaid' }),
    'confirming'
  );
  assert.equal(
    standingOf({ checkout: 'expired', paymentStatus: 'unpaid' }),
    'not-completed'
  );
  assert.equal(standingOf({ paymentStatus: 'paid' }), 'paid');
  assert.equal(
    standingOf({ paymentStatus: 'partially_refunded' }),
    'partly-refunded'
  );
  assert.equal(standingOf({ paymentStatus: 'refunded' }), 'refunded');
  assert.equal(
    standingOf({ paymentStatus: 'paid', dispute: { closedAt: null } }),
    'disputed'
  );
  assert.equal(
    standingOf({
      paymentStatus: 'paid',
      dispute: { closedAt: '2026-01-01', outcome: 'won' },
    }),
    'paid'
  );
  assert.equal(
    standingOf({
      paymentStatus: 'paid',
      dispute: { closedAt: '2026-01-01', outcome: 'lost' },
    }),
    'refunded'
  );
});

test('a paid order offers the newest release’s files, in its own currency', () => {
  const view = readOrderView(order());
  assert.ok(view);
  assert.equal(view.standing, 'paid');
  assert.equal(view.title, 'Made-up wallpapers');
  assert.equal(view.itemId, 'item-1');
  assert.equal(view.seller, 'Made-up seller');
  assert.equal(view.workspaceId, 'w1');
  assert.deepEqual(view.total, { amount: 1200, currency: 'usd' });
  assert.deepEqual(view.files, [
    { grantId: GRANT, fileId: FILE, name: 'wallpapers.zip' },
  ]);
});

test('Buildbase’s answer, the order with its holdings beside it, reads the same (#794)', () => {
  const { holdings, ...alone } = order();
  const view = readOrderView({ order: alone, holdings, subscription: null });
  assert.deepEqual(view, readOrderView(order()));
  assert.equal(view?.standing, 'paid');
  assert.equal(view?.files.length, 1);
});

test('nothing is offered before payment, or from a grant no longer available', () => {
  assert.deepEqual(
    readOrderView(order({ checkout: 'open', paymentStatus: 'unpaid' }))?.files,
    []
  );
  const refunded = order({ paymentStatus: 'refunded', refunded: 1200 });
  refunded.holdings[0].state = 'revoked';
  assert.deepEqual(readOrderView(refunded)?.files, []);
  // A disputed download stays until the dispute is lost.
  assert.equal(
    readOrderView(order({ dispute: { closedAt: null } }))?.files.length,
    1
  );
});

test('links and messages are passed on; anything else is not an order', () => {
  const view = readOrderView(
    order({
      holdings: [
        {
          _id: 'x',
          kind: 'link',
          state: 'available',
          title: 'Join',
          content: { url: 'https://example.com/a' },
        },
        {
          _id: 'y',
          kind: 'message',
          state: 'not_yet',
          title: 'Later',
          content: null,
        },
      ],
    })
  );
  assert.deepEqual(view?.notes, [
    { kind: 'link', title: 'Join', text: 'https://example.com/a' },
  ]);
  assert.equal(readOrderView(null), null);
  assert.equal(readOrderView({ _id: 'nope', currency: 'usd' }), null);
});

test('a download address carries the order, its token, the grant and the file', () => {
  const path = orderFilePath(
    '/order',
    { orderId: ORDER, token: TOKEN },
    { grantId: GRANT, fileId: FILE }
  );
  const url = new URL(`https://mia.levuche.page${path}`);
  assert.equal(url.pathname, '/order/file');
  assert.deepEqual(orderLinkOf(url), { orderId: ORDER, token: TOKEN });
  assert.deepEqual(orderFileOf(url), { grantId: GRANT, fileId: FILE });
  assert.equal(orderFileOf(new URL('https://x/order/file?grant=1')), null);
});

test('the invoice is at the order page’s /invoice, for a paid order not refunded in full (#357)', () => {
  const url = new URL(
    orderInvoicePath('/order', { orderId: ORDER, token: TOKEN }),
    'https://x'
  );
  assert.equal(url.pathname, '/order/invoice');
  assert.deepEqual(orderLinkOf(url), { orderId: ORDER, token: TOKEN });
  for (const standing of ['paid', 'partly-refunded', 'disputed'] as const)
    assert.equal(hasInvoice({ standing }), true, standing);
  for (const standing of ['confirming', 'refunded', 'not-completed'] as const)
    assert.equal(hasInvoice({ standing }), false, standing);
});

test('a deposit is part-paid: what came in, what’s left, what its buyer can pay (#395)', () => {
  const part = (index: number, status: string, paidAt: string | null) => ({
    index,
    amount: index ? 1500 : 500,
    status,
    paidAt,
  });
  const at = '2026-12-01T10:00:00.000Z';
  const order = (rest: string) => ({
    _id: 'a'.repeat(24),
    checkout: 'complete',
    paymentStatus: 'partially_paid',
    currency: 'usd',
    total: 2000,
    paidAt: null,
    parts: [part(0, 'paid', at), part(1, rest, null)],
  });
  const waiting = readOrderView(order('due'))!;
  assert.equal(waiting.standing, 'part-paid');
  assert.equal(waiting.paidAt, at);
  assert.deepEqual(waiting.parts, { paid: 500, left: 1500, payNow: null });
  // Only a card that was refused leaves the rest for the buyer to pay.
  assert.deepEqual(readOrderView(order('failed'))!.parts?.payNow, {
    index: 1,
    amount: 1500,
  });
  assert.equal(readOrderView(order('charging'))!.parts?.payNow, null);
  assert.equal(hasInvoice(waiting), false);
  // A price paid whole has no parts.
  assert.equal(readOrderView({ ...order('due'), parts: [] })!.parts, null);
});

test('a shipped order: lines, method and parcels, with the city and country alone (#400)', () => {
  const line = {
    lineKey: '1',
    itemId: 'item-1',
    itemTitle: 'Made-up shirt',
    typeKey: 'physical',
    variantLabel: 'Large',
    options: [{ axisName: 'Size', valueLabel: 'Large' }],
    quantity: 2,
    subtotal: 5000,
    ships: true,
  };
  const at = (extra: Record<string, unknown> = {}) =>
    readOrderView(
      order({
        lines: [line],
        holdings: [],
        shipping: 500,
        shippingRate: { name: 'Standard', amount: 500 },
        shippingAddress: {
          name: 'Made-up Buyer',
          line1: '12 Made Up Street',
          city: 'Testville',
          postalCode: '97000',
          country: 'us',
        },
        shipments: [],
        ...extra,
      })
    )!;
  const paid = at();
  assert.deepEqual(paid.shipped?.items, [
    {
      name: 'Made-up shirt',
      options: ['Size: Large'],
      quantity: 2,
      amount: 5000,
    },
  ]);
  assert.deepEqual(paid.shipped?.method, { name: 'Standard', amount: 500 });
  assert.deepEqual(paid.shipped?.to, { city: 'Testville', country: 'US' });
  assert.deepEqual(
    paid.shipped?.parcels.map((one) => one.status),
    ['preparing']
  );
  assert.doesNotMatch(
    JSON.stringify(paid),
    /Made Up Street|97000|Made-up Buyer/
  );

  const parcel = (extra: Record<string, unknown>) => ({
    lines: [{ lineKey: '1', quantity: 1 }],
    status: 'in_transit',
    carrier: 'USPS',
    trackingNumber: '9400',
    trackingUrl: 'https://carrier.example/9400',
    trackingLinkable: true,
    ...extra,
  });
  const parcels = (...given: Record<string, unknown>[]) =>
    at({ shipments: given.map(parcel) }).shipped!.parcels;
  // Only a page Buildbase vouches for is a link; the number stays as text.
  assert.equal(parcels({})[0].trackingHref, 'https://carrier.example/9400');
  assert.equal(parcels({ trackingLinkable: false })[0].trackingHref, null);
  assert.equal(
    parcels({ trackingUrl: 'javascript:alert(1)' })[0].trackingHref,
    null
  );
  // Two parcels say what's in each; a cancelled label, a parcel sent back
  // and a return's own label aren't on their way.
  assert.deepEqual(
    parcels(
      { status: 'delivered' },
      { status: 'label_created' },
      { status: 'cancelled' },
      { status: 'returned' },
      { direction: 'return' }
    ).map((one) => [one.status, one.items]),
    [
      ['delivered', ['Made-up shirt, Large × 1']],
      ['preparing', ['Made-up shirt, Large × 1']],
    ]
  );
  // Refunded before it went out, and refunded for where it was going.
  const back = at({
    paymentStatus: 'refunded',
    refunded: 5500,
    shippingRefused: true,
  });
  assert.equal(back.shipped?.parcels[0].status, 'refunded');
  assert.equal(back.shipped?.outside, true);
  assert.equal(at({ buyerCountryRefused: true }).shipped?.outside, true);
  // Nothing ships: no parcel part at all.
  assert.equal(readOrderView(order())?.shipped, null);
});

// Who sold it (#1554): Buildbase's sellerAtSale, the seller as they were
// the day the order was paid. Every name and address is MADE UP.
const AT_SALE = {
  displayName: 'Made-up seller',
  legalName: 'Made Up Person',
  address: ' 1 Made Up Road \n\n Town ',
  country: 'US',
  region: null,
  email: 'seller@example.com',
  taxId: 'MADE-UP-TAX',
};

test('who sold it is read from sellerAtSale: the names and the address alone', () => {
  const view = readOrderView(order({ sellerAtSale: AT_SALE }));
  assert.deepEqual(view?.soldBy, {
    name: 'Made-up seller',
    legalName: 'Made Up Person',
    address: '1 Made Up Road\nTown',
  });
  // Nothing else of the seller reaches the page.
  assert.equal(JSON.stringify(view).includes('seller@example.com'), false);
  assert.equal(JSON.stringify(view).includes('MADE-UP-TAX'), false);
  assert.equal(soldByLine(view!), 'Made-up seller (Made Up Person)');
});

test('an earlier order, or an older Buildbase, names the shown name alone', () => {
  const earlier = readOrderView(order());
  assert.equal(earlier?.soldBy, null);
  assert.equal(soldByLine(earlier!), 'Made-up seller');
  // Malformed or nameless: as if absent.
  assert.equal(readSoldBy('nope'), null);
  assert.equal(readSoldBy({ legalName: 'Made Up Person' }), null);
  // Not known that day: the shown name, and no address.
  assert.deepEqual(
    readSoldBy({
      displayName: 'Made-up seller',
      legalName: null,
      address: null,
    }),
    { name: 'Made-up seller', legalName: null, address: null }
  );
});

test('the line says it as the SDK’s soldByName says it', () => {
  for (const sellerAtSale of [
    undefined,
    { ...AT_SALE },
    { ...AT_SALE, legalName: null },
    { ...AT_SALE, legalName: 'Made-up seller' },
  ]) {
    const view = readOrderView(order(sellerAtSale ? { sellerAtSale } : {}));
    assert.ok(view);
    assert.equal(
      soldByLine(view),
      soldByName({
        seller: { displayName: 'Made-up seller' },
        ...(sellerAtSale ? { sellerAtSale } : {}),
      })
    );
  }
});

test('a membership’s order says when it’s paid next, or that it ends', () => {
  const sub = (more: Record<string, unknown> = {}) =>
    readOrderMembership({
      status: 'active',
      currency: 'usd',
      amount: 500,
      nextPeriodAmount: 500,
      recurring: { interval: 'month' },
      currentPeriodEnd: '2027-01-28T00:00:00.000Z',
      ...more,
    });
  const none = { freeUntil: null, nextOn: null, endsOn: null, over: false };
  const base = {
    price: { amount: 500, currency: 'usd' },
    period: 'month',
    ...none,
  };
  const day = '2027-01-28T00:00:00.000Z';
  assert.deepEqual(sub(), { ...base, nextOn: day });
  assert.deepEqual(sub({ status: 'trialing', trialEnd: day }), {
    ...base,
    freeUntil: day,
  });
  // Cancelled in its trial: nothing is charged, so no price to come.
  assert.deepEqual(
    sub({ status: 'trialing', trialEnd: day, cancelAtPeriodEnd: true }),
    { ...base, endsOn: day }
  );
  assert.deepEqual(sub({ status: 'ended', endedAt: day }), {
    ...base,
    endsOn: day,
    over: true,
  });
  // A payment that was refused has no day it's sure to be paid on.
  assert.deepEqual(sub({ status: 'past_due' }), base);
  for (const wrong of [
    null,
    {},
    { status: 'incomplete' },
    { recurring: { interval: 'week' } },
  ])
    assert.equal(
      wrong && Object.keys(wrong).length
        ? sub(wrong)
        : readOrderMembership(wrong),
      null
    );
});

test('an order paid from a country it isn’t sold in says so (#346)', () => {
  const back = readOrderView(
    order({
      paymentStatus: 'refunded',
      refunded: 1200,
      buyerCountryRefused: true,
    })
  );
  assert.equal(back?.standing, 'refunded');
  assert.equal(back?.notSoldThere, true);
  assert.equal(readOrderView(order())?.notSoldThere, false);
});
