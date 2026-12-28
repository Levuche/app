// The stand-in Buildbase's selling routes (e2e/stand-in-selling.mjs, #185)
// checked against Buildbase's published API contract (contract.ts), so the
// end-to-end tests never pass against answers Buildbase wouldn't give.
//
// After phase 0, recorded dev answers go in fixtures/, one file per
// operation and status: <operationId>.<status>.json, for example
// items.get.200.json. Scrub every id, email and name before committing
// (ids to made-up 24-hex values such as 000000000000000000000001, emails to
// someone@example.com). Each fixture is then checked against the contract,
// and the stand-in's answer to the same operation and status against the
// fixture's shape, key by key.
//
// Run with `npm test`, or alone with
// `node --test src/lib/selling/stand-in.test.ts`.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createSelling,
  MADE_UP_FEE_RULES,
  MADE_UP_SELLER_TERMS,
  SELLER_STATES,
  SELLING_STATES,
  STAND_IN_ORG,
} from '../../../e2e/stand-in-selling.mjs';
import { CLAIMED_AGAIN_PROBLEMS, checkoutRefusal, readBuyItem } from './buy.ts';
import { changeRefusal, readOrderCall } from './booking.ts';
import { newCallTimes, withCallPrice } from './calls.ts';
import { OPERATIONS, type OperationId } from './contract.ts';
import { sellerTermsVersions } from './decisions.ts';
import { feeRuleHash, readFeeRule } from './fees.ts';
import { schemaProblems, shapeDifferences } from './schema-check.ts';
import { readMember, readMovePreview } from './members.ts';
import { readMembership } from './memberships.ts';
import { readPaying } from './member-notices.ts';
import { readService } from './services.ts';
import { sellerTermsDoc, shownTerms } from './seller-terms-text.ts';
import { readFreeTimes } from './times.ts';

type Answer = { status: number; body: unknown };
type Item = {
  _id: string;
  variants: { id: string; prices: { id: string; amount?: number }[] }[];
};
type Checkout = { order: { _id: string }; url: string | null; token: string };

const HOST = 'http://localhost:3101';
const API_TOKEN = `${STAND_IN_ORG}:e2e-not-a-key`;
const selling = createSelling({ host: HOST, apiToken: API_TOKEN });
/** The first answer the stand-in gave for each operation and status. */
const seen = new Map<string, unknown>();

async function call(
  method: string,
  path: string,
  given: {
    body?: unknown;
    headers?: Record<string, string>;
    query?: string;
  } = {}
): Promise<Answer> {
  const answer = await selling.route(method, path, {
    headers: given.headers ?? {},
    query: new URLSearchParams(given.query ?? ''),
    body: async () => given.body ?? {},
    member: () => undefined,
  });
  assert.ok(answer, `${method} ${path} is a stand-in route`);
  return answer as Answer;
}

/** Fails unless the answer is one the operation's contract describes. */
function fits(operation: OperationId, answer: Answer, status: number) {
  assert.equal(answer.status, status, JSON.stringify(answer.body));
  const answers: Partial<Record<number, unknown>> =
    OPERATIONS[operation].answers;
  const schema = answers[status];
  assert.ok(schema, `${operation} answers ${status} in the contract`);
  assert.deepEqual(
    schemaProblems(schema as Parameters<typeof schemaProblems>[0], answer.body),
    [],
    `${operation} ${status} fits the contract`
  );
  const key = `${operation}.${status}`;
  if (!seen.has(key)) seen.set(key, answer.body);
}

const session = { 'x-session-id': 'e2e-buyer' };
const getItem = (id: string) =>
  call('GET', `/api/v1/public/items/${id}`, { headers: session });
const checkout = (
  id: string,
  body: Record<string, unknown> = {},
  headers: Record<string, string> = { authorization: `Bearer ${API_TOKEN}` }
) =>
  call('POST', `/api/v1/server/commerce/guest/items/${id}/checkout`, {
    headers,
    body: {
      successUrl: 'http://localhost:3102/buy/done',
      cancelUrl: 'http://localhost:3102/buy',
      name: 'Test Buyer',
      email: 'buyer@example.com',
      buyerIp: '203.0.113.9',
      ...body,
    },
  });

let workspaceCount = 0;
/** A new workspace with a ready seller and one item on sale. */
async function shop(item: Record<string, unknown> = {}) {
  workspaceCount += 1;
  const workspaceId = `ws${String(workspaceCount).padStart(22, '0')}`;
  await call('POST', '/e2e/seller', { body: { workspaceId, state: 'ready' } });
  const made = await call('POST', '/e2e/item', {
    body: { workspaceId, ...item },
  });
  const { id } = made.body as { id: string };
  return { workspaceId, id };
}

test('an item on sale reads as Buildbase answers it', async () => {
  const { id, workspaceId } = await shop({ title: 'Wallpaper pack' });
  const answer = await getItem(id);
  fits('items.get', answer, 200);
  const item = answer.body as Item & {
    title: string;
    seller: { subject: { type: string; id: string } };
  };
  assert.equal(item.title, 'Wallpaper pack');
  assert.deepEqual(item.seller.subject, { type: 'workspace', id: workspaceId });
});

test('a shipped product (#349) keeps its sizes, and its rates and type read as Buildbase answers them', async () => {
  const { id, workspaceId } = await shop({
    title: 'Made-up shirt',
    typeKey: 'physical',
    content: 'none',
    options: [
      {
        id: 'size',
        name: 'Size',
        values: [
          { id: 's', label: 'Small' },
          { id: 'l', label: 'Large' },
        ],
      },
    ],
    variants: [
      { id: 'small', optionValues: { size: 's' }, amount: 2100, stock: 3 },
      { id: 'large', optionValues: { size: 'l' }, amount: 2500 },
    ],
  });
  const answer = await getItem(id);
  fits('items.get', answer, 200);
  const item = answer.body as Item;
  assert.deepEqual(
    item.variants.map((one) => one.prices[0].amount),
    [2100, 2500]
  );
  const path = `/api/v1/public/workspaces/${workspaceId}/shipping-rates`;
  assert.deepEqual((await call('GET', path)).body, { docs: [] });
  await call('POST', '/e2e/shipping', {
    body: { workspaceId, rates: [{ name: 'Post', amount: 500 }] },
  });
  fits('workspaces.shippingRates.list', await call('GET', path), 200);
  // The server route answers the same rates, by the seller's own id.
  const seller = (answer.body as { seller: { id: string } }).seller.id;
  const server = (query: string, token = API_TOKEN) =>
    call('GET', '/api/v1/server/commerce/shipping-rates', {
      headers: { authorization: `Bearer ${token}` },
      query,
    });
  const own = await server(`sellerId=${seller}`);
  fits('server.commerce.shippingRates.list', own, 200);
  assert.deepEqual(own.body, (await call('GET', path)).body);
  fits('server.commerce.shippingRates.list', await server(''), 400);
  assert.equal((await server(`sellerId=${seller}`, 'x:y')).status, 401);
  // A rate reaches the US alone; a size sells only while it's in stock.
  const buy = (over: Record<string, unknown>) =>
    checkout(id, { variantId: 'small', buyerCountry: 'US', ...over });
  fits(
    'server.commerce.guest.items.checkout.create',
    await buy({ buyerCountry: 'CA' }),
    422
  );
  fits('server.commerce.guest.items.checkout.create', await buy({}), 200);
  await call('POST', '/e2e/item', { body: { id, stocks: { small: 0 } } });
  fits('server.commerce.guest.items.checkout.create', await buy({}), 409);
  fits(
    'itemTypes.get',
    await call('GET', '/api/v1/public/item-types/physical', {
      headers: session,
    }),
    200
  );
});

test('a new call is refused without a price, and a draft with one (#369)', async () => {
  const { workspaceId } = await shop();
  const path = `/api/v1/public/workspaces/${workspaceId}/items`;
  const prices: { id: string; currency: string; mode: string }[] = [
    { id: 'usd', currency: 'usd', mode: 'fixed' },
  ];
  const variants = [{ id: 'one', prices, stock: { mode: 'none' }, data: {} }];
  const create = (given: unknown) =>
    call('POST', path, {
      headers: session,
      body: {
        typeKey: 'call',
        title: 'A call',
        slug: 'a-call',
        booking: newCallTimes('Europe/London'),
        variants: given,
      },
    });
  const refused = await create(variants);
  fits('workspaces.items.create', refused, 422);
  assert.equal(
    (refused.body as { problems: { path: string }[] }).problems[0].path,
    'variants.one.prices.usd'
  );
  for (const amount of [4200, 0]) {
    const made = await create(withCallPrice(variants, amount));
    fits('workspaces.items.create', made, 201);
    const { _id, status } = made.body as { _id: string; status: string };
    assert.equal(status, 'draft');
    assert.equal((await getItem(_id)).status, 404, 'buyers can’t read a draft');
    fits(
      'workspaces.items.get',
      await call('GET', `${path}/${_id}`, { headers: session }),
      200
    );
  }
});

test('a call reads with its hours, zone and rules, and no stock count (#369)', async () => {
  const booking = newCallTimes('Europe/London');
  const { id } = await shop({ title: 'A call', typeKey: 'call', booking });
  const answer = await getItem(id);
  fits('items.get', answer, 200);
  const read = readBuyItem(answer.body, 'default');
  assert.equal(read?.live.call?.timeZone, 'Europe/London');
  assert.equal(read?.live.call?.slotMinutes, 30);
  assert.equal(read?.buy.available, null);
});

test('a call’s free times, held while a buyer pays and given back after (#370)', async () => {
  const booking = {
    ...newCallTimes('Europe/London'),
    weekly: Object.fromEntries(
      ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
        day,
        [{ from: '09:00', to: '17:00' }],
      ])
    ),
  };
  const { id } = await shop({ typeKey: 'call', booking, amount: 2000 });
  const times = async (query = '') =>
    call('GET', `/api/v1/public/items/${id}/slots`, {
      headers: session,
      query,
    });
  const starts = async () =>
    readFreeTimes((await times('variantId=default')).body)!.map(
      (one) => one.start
    );
  const listed = await times('variantId=default');
  fits('items.slots.list', listed, 200);
  const [slotStart, next] = await starts();
  assert.ok(next > slotStart);

  // No time, or one off the hours, is refused; so is a time on a download.
  const pay = 'server.commerce.guest.items.checkout.create';
  for (const [body, code] of [
    [{}, 'slot_required'],
    [{ slotStart: '2099-01-01T03:07:00.000Z' }, 'slot_invalid'],
  ] as const) {
    const refused = await checkout(id, body);
    fits(pay, refused, 422);
    const { problems } = refused.body as { problems: { code: string }[] };
    assert.equal(problems[0].code, code);
    assert.equal(
      checkoutRefusal(422, 'CHECKOUT_REFUSED', problems),
      'slot-taken'
    );
  }
  const other = await shop();
  fits(pay, await checkout(other.id, { slotStart }), 422);
  fits(
    'items.slots.list',
    await call('GET', `/api/v1/public/items/${other.id}/slots`, {
      headers: session,
    }),
    422
  );

  // Held while Stripe's page is open: nobody else gets it.
  const held = await checkout(id, { slotStart });
  fits(pay, held, 200);
  assert.ok(!(await starts()).includes(slotStart));
  const second = await checkout(id, { slotStart });
  fits(pay, second, 409);
  assert.equal((second.body as { code: string }).code, 'SLOT_UNAVAILABLE');
  // Left unpaid, it's free again; paid, it stays taken.
  selling.finishCheckout((held.body as Checkout).order._id, false);
  assert.ok((await starts()).includes(slotStart));
  const paid = await checkout(id, { slotStart });
  selling.finishCheckout((paid.body as Checkout).order._id, true);
  assert.ok(!(await starts()).includes(slotStart));
  await call('POST', '/e2e/take-slot', { body: { id, slotStart: next } });
  assert.ok(!(await starts()).includes(next));
});

test('a guest moves and cancels a booking by the creator’s rules (#371)', async () => {
  const { id } = await shop({
    typeKey: 'call',
    booking: newCallTimes('Europe/London'),
    amount: 2000,
  });
  const starts = async () =>
    readFreeTimes(
      (
        await call('GET', `/api/v1/public/items/${id}/slots`, {
          headers: session,
        })
      ).body
    )!.map((one) => one.start);
  const [, , ...later] = await starts();
  const slotStart = later.at(-1)!;
  const to = later.at(-2)!;
  const { order, token } = (await checkout(id, { slotStart })).body as Checkout;
  const ask = (path = '', body?: unknown, with_ = token) =>
    call(
      path ? 'POST' : 'GET',
      `/api/v1/guest/${STAND_IN_ORG}/orders/${order._id}/booking${path}`,
      { headers: { 'x-order-token': with_ }, body }
    );
  // Nothing to read until it's paid, and never with another token.
  fits('storefront.orders.booking.list', await ask(), 404);
  selling.finishCheckout(order._id, true);
  fits('storefront.orders.booking.list', await ask('', undefined, 'no'), 404);
  const booked = await ask();
  fits('storefront.orders.booking.list', booked, 200);
  const read = readOrderCall(booked.body)!;
  assert.equal(read.start, slotStart);
  assert.deepEqual(
    [read.canCancel, read.canMove, read.refund, read.moved],
    [true, true, 'full', false]
  );

  const move = 'storefront.orders.booking.reschedule.create';
  const off = await ask('/reschedule', { slotStart: '2099-01-01T00:07:00Z' });
  fits(move, off, 422);
  const { code, problems } = off.body as {
    code: string;
    problems: { code: string }[];
  };
  assert.equal(changeRefusal(code, problems), 'slot-taken');
  // A far-off time: an early one can start inside the 24-hour cancel window,
  // depending on the hour the test runs, and is then refused for that instead.
  const taken = later.at(-3)!;
  await call('POST', '/e2e/take-slot', { body: { id, slotStart: taken } });
  fits(move, await ask('/reschedule', { slotStart: taken }), 409);
  const moved = await ask('/reschedule', { slotStart: to });
  fits(move, moved, 200);
  assert.equal(readOrderCall(moved.body)?.start, to);
  assert.ok((await starts()).includes(slotStart), 'its old time is free');

  const cancel = 'storefront.orders.booking.cancel.create';
  await call('POST', '/e2e/booking-soon', {
    body: { orderId: order._id, minutes: 300 },
  });
  const late = await ask('/cancel', {});
  fits(cancel, late, 422);
  assert.equal(
    changeRefusal(
      'BOOKING_CHANGE_REFUSED',
      (late.body as { problems: { code: string }[] }).problems
    ),
    'cancel-closed'
  );
  await call('POST', '/e2e/booking-soon', {
    body: { orderId: order._id, minutes: 3000 },
  });
  const cancelled = await ask('/cancel', {});
  fits(cancel, cancelled, 200);
  assert.equal(
    (cancelled.body as { refund: { amount: number } }).refund.amount,
    2000
  );
  assert.equal(readOrderCall((await ask()).body)?.status, 'cancelled');
});

test('a service reads with its packages, deposit, delivery time and questions (#348)', async () => {
  const { id } = await shop({
    service: {
      days: 7,
      tiers: [
        { label: 'Small', amount: 4000, deposit: 5000 },
        { label: 'Large', amount: 9000, stock: 2 },
      ],
      questions: [
        { slug: 'brief', title: 'What do you need?', type: 'text', max: 2000 },
      ],
    },
  });
  const answer = await getItem(id);
  fits('items.get', answer, 200);
  assert.deepEqual(readService(answer.body), {
    days: 7,
    tiers: [
      {
        variantId: 'package-1',
        priceId: 'usd-4000',
        name: 'Small',
        amount: 4000,
        depositBps: 5000,
      },
      {
        variantId: 'package-2',
        priceId: 'usd-9000',
        name: 'Large',
        amount: 9000,
        depositBps: null,
      },
    ],
    questions: [
      {
        key: 'brief',
        label: 'What do you need?',
        kind: 'longText',
        required: false,
      },
    ],
  });
});

test('a membership is joined, moved, cancelled and kept as Buildbase answers it (#346)', async () => {
  const { id, workspaceId } = await shop({
    title: 'Fan club',
    membership: {
      trialDays: 7,
      tiers: [
        { name: 'Fan', month: 500, year: 5000, perks: ['A post a week'] },
        { name: 'Friend', month: 1500 },
      ],
    },
  });
  const item = await getItem(id);
  fits('items.get', item, 200);
  const terms = readMembership(item.body);
  assert.ok(terms, 'a page can sell it');
  assert.equal(terms.trialDays, 7);
  assert.deepEqual(
    terms.tiers.map((one) => [one.name, one.month.amount, one.year?.amount]),
    [
      ['Fan', 500, 5000],
      ['Friend', 1500, undefined],
    ]
  );
  const key = { authorization: `Bearer ${API_TOKEN}` };
  const { variantId, priceId } = terms.tiers[0].month;
  const join = async (more = {}) => {
    const bought = await checkout(id, { variantId, priceId, ...more });
    const { order, token } = bought.body as Checkout;
    const read = async () => {
      const answer = await call(
        'GET',
        `/api/v1/guest/${STAND_IN_ORG}/orders/${order._id}`,
        { headers: { 'x-order-token': token } }
      );
      return readMember(
        answer.body,
        { orderId: order._id, token },
        workspaceId
      );
    };
    // Nothing runs until it's paid.
    assert.equal(await read(), null);
    selling.finishCheckout(order._id, true);
    const member = await read();
    assert.ok(member);
    return { member, read };
  };
  const { member, read } = await join();
  assert.equal(member.status, 'trial');
  assert.equal(member.opens, true);
  assert.equal(member.welcome, 'Welcome in.');
  assert.equal(member.nextCharge?.amount, 500);
  const at = `/api/v1/server/commerce/subscriptions/${member.subscriptionId}`;
  const one = await call('GET', at, { headers: key });
  assert.equal(readPaying(one.body)?.status, 'trialing');

  const friend = terms.tiers[1].month.variantId;
  const said = await call('GET', `${at}/change-preview`, {
    headers: key,
    query: `variantId=${friend}`,
  });
  assert.deepEqual(readMovePreview(said.body, friend), {
    dueNow: 0,
    currency: 'usd',
    amount: 1500,
    from: null,
  });
  const press = (what: string, body = {}) =>
    call('POST', `${at}/${what}`, { headers: key, body });
  await press('change', { variantId: friend });
  assert.equal((await read())?.variantId, friend);
  await press('cancel', { mode: 'at_period_end' });
  assert.equal((await read())?.status, 'ending');
  await press('resume');
  assert.equal((await read())?.status, 'trial');
  await press('cancel', { mode: 'now' });
  const over = await read();
  assert.equal(over?.status, 'ended');
  assert.equal(over.opens, false);

  // By the year, for another year.
  const { variantId: year, priceId: yearly } = terms.tiers[0].year!;
  const again = await join({ variantId: year, priceId: yearly });
  assert.equal(again.member.nextCharge?.amount, 5000);
  const sold = await call(
    'GET',
    `/api/v1/public/workspaces/${workspaceId}/sales/subscriptions`,
    { headers: session }
  );
  const { docs } = sold.body as { docs: { status: string }[] };
  assert.deepEqual(
    docs.map(({ status }) => status),
    ['trialing', 'ended']
  );
});

test('guest checkout has no field for a buyer’s answers (#348)', async () => {
  // Why Levuche keeps the answers: Buildbase refuses any field it doesn't
  // know, and it knows none for them.
  const { id } = await shop();
  for (const field of ['answers', 'questions', 'metadata'])
    assert.equal(
      (await checkout(id, { [field]: { brief: 'Made-up answer' } })).status,
      400,
      field
    );
});

test('an item read without a credential is refused, as Buildbase does', async () => {
  const { id } = await shop();
  const answer = await call('GET', `/api/v1/public/items/${id}`);
  assert.deepEqual(answer, { status: 401, body: 'Unauthorized' });
});

test('a removed or unknown item is not found, a bad id is refused', async () => {
  const { id } = await shop();
  await call('POST', '/e2e/item', { body: { id, state: 'removed' } });
  fits('items.get', await getItem(id), 404);
  fits('items.get', await getItem('0'.repeat(24)), 404);
  fits('items.get', await getItem('not-an-id'), 400);
  fits('server.commerce.guest.items.checkout.create', await checkout(id), 404);
});

test('a price change retires the old price', async () => {
  const { id } = await shop({ amount: 1500 });
  const before = (await getItem(id)).body as Item;
  const old = before.variants[0].prices[0];
  await call('POST', '/e2e/item', { body: { id, amount: 1800 } });
  const after = await getItem(id);
  fits('items.get', after, 200);
  const prices = (after.body as Item).variants[0].prices;
  assert.equal(prices.length, 1);
  assert.equal(prices[0].amount, 1800);
  assert.notEqual(prices[0].id, old.id);
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { priceId: old.id }),
    422
  );
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { amount: 1500 }),
    422
  );
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { priceId: prices[0].id, amount: 1800 }),
    200
  );
});

test('a guest checkout answers an order, a page on the stand-in and a token', async () => {
  const { id, workspaceId } = await shop({ amount: 1200 });
  const answer = await checkout(id);
  fits('server.commerce.guest.items.checkout.create', answer, 200);
  const { order, url, token } = answer.body as Checkout;
  assert.ok(url?.startsWith(`${HOST}/item-checkout?order=`));

  const read = (with_: string) =>
    call('GET', `/api/v1/guest/${STAND_IN_ORG}/orders/${order._id}`, {
      headers: { 'x-order-token': with_ },
    });
  const open = await read(token);
  fits('storefront.orders.get', open, 200);
  assert.equal(
    (open.body as { order: { paymentStatus: string } }).order.paymentStatus,
    'unpaid'
  );
  fits('storefront.orders.get', await read('wrong'), 404);
  // An unpaid order has no invoice.
  fits(
    'storefront.orders.invoicePdf.list',
    await call(
      'GET',
      `/api/v1/guest/${STAND_IN_ORG}/orders/${order._id}/invoice.pdf`,
      { headers: { 'x-order-token': token } }
    ),
    404
  );
  fits(
    'storefront.orders.get',
    await call('GET', `/api/v1/guest/${STAND_IN_ORG}/orders/nope`),
    400
  );

  // Paid, the buyer goes back with the order and its token, as Buildbase
  // sends them.
  assert.equal(
    selling.finishCheckout(order._id, true),
    `http://localhost:3102/buy/done?order=${order._id}&token=${token}`
  );
  const paid = await read(token);
  fits('storefront.orders.get', paid, 200);
  const body = paid.body as {
    order: { paymentStatus: string };
    holdings: {
      _id: string;
      content: { releases: { files: { _id: string }[] }[] };
    }[];
  };
  assert.equal(body.order.paymentStatus, 'paid');
  assert.equal(body.holdings.length, 1);

  // A file it gives has a five-minute link; anything else is not found.
  const grantId = body.holdings[0]._id;
  const fileId = body.holdings[0].content.releases[0].files[0]._id;
  const download = (with_: string, file = fileId) =>
    call(
      'POST',
      `/api/v1/guest/${STAND_IN_ORG}/orders/${order._id}/downloads`,
      {
        headers: { 'x-order-token': with_ },
        body: { grantId, fileId: file },
      }
    );
  const link = await download(token);
  fits('storefront.orders.downloads.create', link, 200);
  assert.ok(
    (link.body as { url: string }).url.startsWith(
      `${HOST}/api/v1/downloads/${STAND_IN_ORG}`
    )
  );
  fits('storefront.orders.downloads.create', await download('wrong'), 404);
  fits(
    'storefront.orders.downloads.create',
    await download(token, '0'.repeat(24)),
    404
  );

  // A paid order's invoice is a PDF, issued on its first download and kept
  // on the order; a wrong token or a bad id is refused.
  const invoice = (with_: string, id = order._id) =>
    call('GET', `/api/v1/guest/${STAND_IN_ORG}/orders/${id}/invoice.pdf`, {
      headers: { 'x-order-token': with_ },
    });
  const pdf = (await invoice(token)) as Answer & { type?: string };
  fits('storefront.orders.invoicePdf.list', pdf, 200);
  assert.equal(pdf.type, 'application/pdf');
  const issued = (
    (await read(token)).body as {
      order: { invoice: { number: string; issuedAt: string } };
    }
  ).order;
  fits('storefront.orders.get', await read(token), 200);
  assert.match(issued.invoice.number, /^INV-/);
  const again = await invoice(token);
  assert.equal(again.body, pdf.body);
  assert.deepEqual(
    ((await read(token)).body as { order: typeof issued }).order.invoice,
    issued.invoice,
    'the invoice is issued once'
  );
  fits('storefront.orders.invoicePdf.list', await invoice('wrong'), 404);
  fits('storefront.orders.invoicePdf.list', await invoice(token, 'nope'), 400);
  fits(
    'storefront.orders.invoicePdf.list',
    await invoice(token, '0'.repeat(24)),
    404
  );

  // The log says what was asked and how it was answered, never who asked.
  const calls = (
    await call('GET', '/e2e/calls', { query: `workspaceId=${workspaceId}` })
  ).body as Record<string, unknown>[];
  assert.equal(calls.length, 1);
  assert.equal(calls[0].kind, 'checkout');
  assert.equal(calls[0].status, 200);
  assert.doesNotMatch(JSON.stringify(calls), /buyer@example\.com|Test Buyer/);
});

test('a free claim completes at once; the same email claiming again is refused (#365)', async () => {
  const { id, workspaceId } = await shop({ amount: 0 });
  const first = await checkout(id, { email: 'Claimer@Example.com' });
  fits('server.commerce.guest.items.checkout.create', first, 200);
  const { order, url, token } = first.body as Checkout & {
    order: { checkout: string; paymentStatus: string; total: number };
  };
  // No payment page: the order is claimed, and its token opens it.
  assert.equal(url, null);
  assert.equal(order.checkout, 'complete');
  assert.equal(order.paymentStatus, 'paid');
  assert.equal(order.total, 0);
  assert.ok(token);
  const read = await call(
    'GET',
    `/api/v1/guest/${STAND_IN_ORG}/orders/${order._id}`,
    { headers: { 'x-order-token': token } }
  );
  fits('storefront.orders.get', read, 200);

  // The same email, in other letters: refused with the per-buyer problem
  // the app reads as claimed already.
  const again = await checkout(id, { email: 'claimer@example.com' });
  fits('server.commerce.guest.items.checkout.create', again, 422);
  const refused = again.body as { code: string; problems: { code: string }[] };
  assert.equal(refused.code, 'CHECKOUT_REFUSED');
  assert.ok(CLAIMED_AGAIN_PROBLEMS.includes(refused.problems[0].code));
  assert.equal(
    checkoutRefusal(422, refused.code, refused.problems),
    'claimed-already'
  );
  // Another email claims it.
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { email: 'other@example.com' }),
    200
  );

  // The receipt links the page's /order with the order and its token.
  const receipts = (
    await call('GET', '/e2e/receipts', { query: `workspaceId=${workspaceId}` })
  ).body as { orderId: string; link: string }[];
  assert.equal(receipts.length, 2);
  const link = new URL(receipts[0].link);
  assert.equal(link.searchParams.get('order'), order._id);
  assert.equal(link.searchParams.get('token'), token);
  // The call log never keeps the buyer's email.
  const calls = (
    await call('GET', '/e2e/calls', { query: `workspaceId=${workspaceId}` })
  ).body;
  assert.doesNotMatch(JSON.stringify(calls), /example\.com|claimer/i);
});

test('a free item with no per-buyer limit takes the same email again, as Buildbase did on dev (#1279)', async () => {
  const { id } = await shop({ amount: 0, perBuyerLimit: null });
  const item = (await getItem(id)).body as {
    variants: { stock: Record<string, unknown> }[];
  };
  assert.equal('perBuyerLimit' in item.variants[0].stock, false);
  for (let claim = 0; claim < 2; claim += 1)
    fits(
      'server.commerce.guest.items.checkout.create',
      await checkout(id, { email: 'twice@example.com' }),
      200
    );
  // A limit of 2 takes a second claim and refuses a third.
  const two = await shop({ amount: 0, perBuyerLimit: 2 });
  for (let claim = 0; claim < 2; claim += 1)
    fits(
      'server.commerce.guest.items.checkout.create',
      await checkout(two.id, { email: 'twice@example.com' }),
      200
    );
  const third = await checkout(two.id, { email: 'twice@example.com' });
  fits('server.commerce.guest.items.checkout.create', third, 422);
});

test('a tip (#361): pay what you want, amounts checked, a message grant once paid', async () => {
  // Made up, like every amount here.
  const least = 300;
  const most = 5000;
  const { id, workspaceId } = await shop({
    typeKey: 'tip',
    content: 'message',
    pwyw: { minimum: least, maximum: most },
  });
  const read = await getItem(id);
  fits('items.get', read, 200);
  assert.equal((read.body as { typeKey: string }).typeKey, 'tip');

  // Below the least or above the most: refused, no order.
  for (const amount of [least - 1, most + 1]) {
    const refused = await checkout(id, { amount });
    fits('server.commerce.guest.items.checkout.create', refused, 422);
    assert.equal((refused.body as { code: string }).code, 'CHECKOUT_REFUSED');
  }

  const answer = await checkout(id, { amount: least + 200 });
  fits('server.commerce.guest.items.checkout.create', answer, 200);
  const { order, token } = answer.body as Checkout;
  selling.finishCheckout(order._id, true);
  const paid = await call(
    'GET',
    `/api/v1/guest/${STAND_IN_ORG}/orders/${order._id}`,
    { headers: { 'x-order-token': token } }
  );
  fits('storefront.orders.get', paid, 200);
  const body = paid.body as {
    order: { total: number; lines: { typeKey: string }[] };
    holdings: { kind: string; title: string; content: { text?: string } }[];
  };
  assert.equal(body.order.total, least + 200);
  assert.equal(body.order.lines[0].typeKey, 'tip');
  assert.deepEqual(
    body.holdings.map((one) => [one.kind, one.title]),
    [['message', '']]
  );
  assert.equal(typeof body.holdings[0].content.text, 'string');

  const calls = (
    await call('GET', '/e2e/calls', { query: `workspaceId=${workspaceId}` })
  ).body as { status: number }[];
  assert.deepEqual(
    calls.map((one) => one.status),
    [422, 422, 200]
  );
});

test('a cancelled checkout gives its stock back', async () => {
  const { id } = await shop({ stock: 1 });
  const { order } = (await checkout(id)).body as Checkout;
  fits('server.commerce.guest.items.checkout.create', await checkout(id), 409);
  assert.equal(
    selling.finishCheckout(order._id, false),
    'http://localhost:3102/buy'
  );
  fits('server.commerce.guest.items.checkout.create', await checkout(id), 200);
});

test('only a seller that can sell sells', async () => {
  for (const state of Object.keys(SELLER_STATES)) {
    const { id, workspaceId } = await shop();
    await call('POST', '/e2e/seller', { body: { workspaceId, state } });
    const answer = await checkout(id);
    if (SELLING_STATES.includes(state))
      fits('server.commerce.guest.items.checkout.create', answer, 200);
    else {
      fits('server.commerce.guest.items.checkout.create', answer, 409);
      assert.equal(
        (answer.body as { code: string }).code,
        'SELLER_CANNOT_SELL',
        state
      );
    }
  }
});

test('a sold-out item answers OUT_OF_STOCK', async () => {
  const { id } = await shop();
  await call('POST', '/e2e/item', { body: { id, state: 'sold_out' } });
  const answer = await checkout(id);
  fits('server.commerce.guest.items.checkout.create', answer, 409);
  assert.equal((answer.body as { code: string }).code, 'OUT_OF_STOCK');
  fits('items.get', await getItem(id), 200);
});

test('selling switched off answers 503 for that workspace only', async () => {
  const off = await shop();
  const on = await shop();
  await call('POST', '/e2e/selling-off', {
    body: { off: true, workspaceId: off.workspaceId },
  });
  fits('items.get', await getItem(off.id), 503);
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(off.id),
    503
  );
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(on.id),
    200
  );
  await call('POST', '/e2e/selling-off', {
    body: { off: false, workspaceId: off.workspaceId },
  });
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(off.id),
    200
  );
});

test('the guest checkout limit answers 429 GUEST_CHECKOUT_LIMITED', async () => {
  const { id, workspaceId } = await shop();
  await call('POST', '/e2e/rate-limit', { body: { on: true, workspaceId } });
  fits('server.commerce.guest.items.checkout.create', await checkout(id), 429);
  await call('POST', '/e2e/rate-limit', { body: { on: false, workspaceId } });
  fits('server.commerce.guest.items.checkout.create', await checkout(id), 200);
});

test('the guest checkout limit counts each buyer address on its own (#350)', async () => {
  const { id } = await shop();
  const buyerIp = '198.51.100.7';
  await call('POST', '/e2e/rate-limit', { body: { on: true, buyerIp } });
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { buyerIp }),
    429
  );
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { buyerIp: '198.51.100.8' }),
    200
  );
  await call('POST', '/e2e/rate-limit', { body: { on: false, buyerIp } });
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { buyerIp }),
    200
  );
});

test('a checkout Buildbase would refuse is refused the same way', async () => {
  const { id } = await shop();
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { email: 'not an email' }),
    422
  );
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { name: '' }),
    400
  );
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { buyerEmail: 'someone@example.com' }),
    400
  );
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { successUrl: 'http://example.com/done' }),
    400
  );
  fits(
    'server.commerce.guest.items.checkout.create',
    await checkout(id, { buyerIp: undefined }),
    400
  );
  // The server route takes the org API key only.
  assert.equal((await checkout(id, {}, {})).status, 401);
  assert.equal(
    (await checkout(id, {}, { authorization: 'Bearer someone:else' })).status,
    401
  );
});

test('a workspace reads its seller in each state', async () => {
  for (const [state, status] of Object.entries(SELLER_STATES)) {
    const workspaceId = `wsstate${state}`;
    await call('POST', '/e2e/seller', { body: { workspaceId, state } });
    const answer = await call(
      'GET',
      `/api/v1/public/workspaces/${workspaceId}/selling`
    );
    fits('workspaces.selling.list', answer, 200);
    const { seller } = answer.body as { seller: { status: string } | null };
    assert.equal(seller?.status ?? null, status, state);
    const back = await call('GET', '/e2e/seller', {
      query: `workspaceId=${workspaceId}`,
    });
    assert.equal((back.body as { state: string }).state, state);
  }
});

test('a workspace lists only its own published items, newest first (#188)', async () => {
  const { workspaceId, id: first } = await shop({ title: 'First pack' });
  const second = (
    await call('POST', '/e2e/item', {
      body: { workspaceId, title: 'Second pack' },
    })
  ).body as { id: string };
  const gone = (
    await call('POST', '/e2e/item', { body: { workspaceId, title: 'Gone' } })
  ).body as { id: string };
  await call('POST', '/e2e/item', { body: { id: gone.id, state: 'removed' } });
  const other = await shop({ title: 'Someone else’s' });
  const answer = await call(
    'GET',
    `/api/v1/public/workspaces/${workspaceId}/items`,
    { query: 'status=published&limit=100' }
  );
  fits('workspaces.items.list', answer, 200);
  const { docs } = answer.body as { docs: Item[] };
  assert.deepEqual(
    docs.map((doc) => doc._id),
    [second.id, first]
  );
  assert.ok(!docs.some((doc) => doc._id === other.id));
});

test('a workspace reads its own item’s benefits and its files’ releases (#357)', async () => {
  const { workspaceId, id } = await shop({ title: 'Made-up guide' });
  const own = (path: string, query = '') =>
    call('GET', `/api/v1/public/workspaces/${workspaceId}${path}`, { query });
  const read = await own(`/items/${id}`);
  fits('workspaces.items.get', read, 200);
  const { benefits } = read.body as {
    benefits: { kind: string; seriesId?: string }[];
  };
  assert.equal(benefits[0].kind, 'file');
  const seriesId = benefits[0].seriesId;
  assert.ok(seriesId);
  const published = await own(
    '/releases',
    `seriesId=${seriesId}&status=published&limit=1`
  );
  fits('workspaces.releases.list', published, 200);
  assert.equal((published.body as { docs: unknown[] }).docs.length, 1);
  // A release still a draft isn't published; content none has no file.
  await call('POST', '/e2e/item', { body: { id, content: 'draft-file' } });
  const draft = await own(
    '/releases',
    `seriesId=${seriesId}&status=published&limit=1`
  );
  fits('workspaces.releases.list', draft, 200);
  assert.equal((draft.body as { docs: unknown[] }).docs.length, 0);
  await call('POST', '/e2e/item', { body: { id, content: 'none' } });
  const empty = await own(`/items/${id}`);
  fits('workspaces.items.get', empty, 200);
  assert.deepEqual((empty.body as { benefits: unknown[] }).benefits, []);
  // Buyers see only each benefit's kind; another workspace's item is 404.
  await call('POST', '/e2e/item', { body: { id, content: 'link' } });
  fits('items.get', await getItem(id), 200);
  const other = await shop();
  fits(
    'workspaces.items.get',
    await call(
      'GET',
      `/api/v1/public/workspaces/${workspaceId}/items/${other.id}`
    ),
    404
  );
  fits('workspaces.items.get', await own('/items/not-an-id'), 400);
});

test('Pause seller takes only the org key, pauses once and is logged', async () => {
  const { workspaceId } = await shop();
  const path = `/api/v1/server/commerce/sellers/${selling.sellerId(workspaceId)}/pause`;
  const pause = (headers: Record<string, string>, body: unknown = {}) =>
    call('POST', path, { headers, body });
  const key = { authorization: `Bearer ${API_TOKEN}` };

  assert.equal((await pause({})).status, 401);
  fits(
    'server.commerce.sellers.pause.create',
    await pause(key, { why: 'x' }),
    400
  );
  fits(
    'server.commerce.sellers.pause.create',
    await pause(key, { reason: 'Paused by staff' }),
    200
  );
  fits('server.commerce.sellers.pause.create', await pause(key), 409);
  fits(
    'server.commerce.sellers.pause.create',
    await call(
      'POST',
      `/api/v1/server/commerce/sellers/${'f'.repeat(24)}/pause`,
      {
        headers: key,
      }
    ),
    404
  );
  const selling_ = await call(
    'GET',
    `/api/v1/public/workspaces/${workspaceId}/selling`
  );
  assert.equal(
    (selling_.body as { seller: { status: string } }).seller.status,
    'paused'
  );
  const calls = (
    await call('GET', '/e2e/calls', { query: `workspaceId=${workspaceId}` })
  ).body as { kind: string; status: number; reason: string | null }[];
  assert.deepEqual(
    calls.map(({ kind, status }) => [kind, status]),
    [
      ['pause-seller', 400],
      ['pause-seller', 200],
      ['pause-seller', 409],
    ]
  );
  assert.equal(calls[1].reason, 'Paused by staff');
});

test("List sellers takes only the org key and answers a workspace's seller (#771)", async () => {
  const { workspaceId } = await shop();
  const key = { authorization: `Bearer ${API_TOKEN}` };
  const list = (query: string, headers: Record<string, string> = key) =>
    call('GET', '/api/v1/server/commerce/sellers', { headers, query });

  assert.equal((await list(`workspaceId=${workspaceId}`, {})).status, 401);
  fits('server.commerce.sellers.list', await list('limit=100'), 400);
  const found = await list(`workspaceId=${workspaceId}`);
  fits('server.commerce.sellers.list', found, 200);
  assert.deepEqual(
    (found.body as { docs: { id: string; workspaceId: string }[] }).docs.map(
      ({ id, workspaceId: of }) => [id, of]
    ),
    [[selling.sellerId(workspaceId), workspaceId]]
  );
  const none = await list('workspaceId=ws-that-never-sold');
  assert.deepEqual((none.body as { docs: unknown[] }).docs, []);
});

test('the org key exchanges for a session, and nothing else does (#190)', async () => {
  const exchange = (body: unknown) =>
    call('POST', '/api/v1/public/token/exchange', { body });
  fits('token.exchange.create', await exchange({ token: API_TOKEN }), 200);
  fits('token.exchange.create', await exchange({}), 400);
  assert.equal((await exchange({ token: 'someone:else' })).status, 401);
});

test('the check catches a renamed key or a changed shape', () => {
  const answer = { ...(seen.get('items.get.200') as Record<string, unknown>) };
  answer.id = answer._id;
  delete answer._id;
  const schema = OPERATIONS['items.get'].answers[200];
  assert.ok(schemaProblems(schema, answer).includes('$._id: missing'));
  assert.ok(
    schemaProblems(schema, { ...answer, _id: 'x', typeVersion: '1' }).some(
      (problem) => problem.startsWith('$.typeVersion')
    )
  );
  assert.deepEqual(
    shapeDifferences({ a: 1, b: [{ c: 'x' }] }, { a: 2, b: [{ d: 'y' }] }),
    ['$.b[0].c: only in the stand-in', '$.b[0].d: only recorded']
  );
});

test('a workspace’s sales list its own orders, with the buyer, newest first (#438)', async () => {
  const { workspaceId, id } = await shop({ title: 'Sold pack', amount: 1200 });
  const other = await shop({ title: 'Someone else’s' });
  const first = (await checkout(id)).body as Checkout;
  selling.finishCheckout(first.order._id, true);
  const left = (await checkout(id, { name: 'Left', email: 'left@example.com' }))
    .body as Checkout;
  selling.finishCheckout(left.order._id, false);
  await checkout(other.id);

  const answer = await call(
    'GET',
    `/api/v1/public/workspaces/${workspaceId}/sales`,
    { headers: session, query: 'limit=50&page=1' }
  );
  fits('workspaces.sales.list', answer, 200);
  const body = answer.body as {
    docs: {
      _id: string;
      paymentStatus: string;
      buyer: { name: string; email: string };
      appFee: number;
      sellerAmount: number;
      total: number;
    }[];
    totalDocs: number;
  };
  // Both of its orders, the left one first, and none of the other's.
  assert.deepEqual(
    body.docs.map((doc) => doc._id),
    [left.order._id, first.order._id]
  );
  const paid = body.docs[1];
  assert.equal(paid.paymentStatus, 'paid');
  assert.deepEqual(paid.buyer, {
    type: 'guest',
    id: null,
    email: 'buyer@example.com',
    name: 'Test Buyer',
  } as unknown as typeof paid.buyer);
  assert.equal(paid.appFee + paid.sellerAmount, paid.total);

  const onlyPaid = await call(
    'GET',
    `/api/v1/public/workspaces/${workspaceId}/sales`,
    { headers: session, query: 'paymentStatus=paid' }
  );
  assert.deepEqual(
    (onlyPaid.body as typeof body).docs.map((doc) => doc._id),
    [first.order._id]
  );
  fits(
    'workspaces.sales.list',
    await call('GET', `/api/v1/public/workspaces/${workspaceId}/sales`, {
      query: 'limit=0',
    }),
    400
  );
});

test('a refund that saw an old total is refused with what is refunded and left now (#1553)', async () => {
  const { workspaceId, id } = await shop({ title: 'Raced', amount: 1200 });
  const paid = (await checkout(id)).body as Checkout;
  selling.finishCheckout(paid.order._id, true);
  const refund = (body: Record<string, unknown>) =>
    call(
      'POST',
      `/api/v1/public/workspaces/${workspaceId}/sales/${paid.order._id}/refund`,
      { headers: session, body }
    );
  // Somebody else refunds 500 in another tab.
  await call('POST', '/e2e/order', {
    body: { orderId: paid.order._id, refundedBy: 500 },
  });
  const raced = await refund({ seenRefunded: 0 });
  fits('workspaces.sales.refund.create', raced, 409);
  assert.deepEqual(
    [
      (raced.body as { refunded: number }).refunded,
      (raced.body as { left: number }).left,
    ],
    [500, 700]
  );
  // Nothing went back for the refused one; with the total of now it goes.
  const done = await refund({ seenRefunded: 500 });
  fits('workspaces.sales.refund.create', done, 200);
  assert.equal(
    (done.body as { order: { refunded: number } }).order.refunded,
    1200
  );
  // A platform from before the selling release refuses the field, as the
  // SDK expects of it (it then asks again without it).
  const old = await shop({ title: 'Old platform', amount: 1200 });
  const oldPaid = (await checkout(old.id)).body as Checkout;
  selling.finishCheckout(oldPaid.order._id, true);
  await call('POST', '/e2e/old-platform', {
    body: { workspaceId: old.workspaceId, on: true },
  });
  const path = `/api/v1/public/workspaces/${old.workspaceId}/sales/${oldPaid.order._id}/refund`;
  const oldRefused = await call('POST', path, {
    headers: session,
    body: { seenRefunded: 0 },
  });
  assert.equal(oldRefused.status, 400);
  fits(
    'workspaces.sales.refund.create',
    await call('POST', path, { headers: session, body: {} }),
    200
  );
});

test('a receipt goes again once a minute and three times a day, to the masked address (#1553)', async () => {
  const { workspaceId, id } = await shop({ title: 'Receipted', amount: 1200 });
  const paid = (await checkout(id)).body as Checkout;
  selling.finishCheckout(paid.order._id, true);
  const path = (orderId: string) =>
    `/api/v1/public/workspaces/${workspaceId}/sales/${orderId}/receipt/resend`;
  const resend = (orderId = paid.order._id) =>
    call('POST', path(orderId), { headers: session });

  const sent = await resend();
  fits('workspaces.sales.receipt.resend.create', sent, 200);
  assert.equal((sent.body as { sentTo: string }).sentTo, 'b•••@example.com');
  // Again at once: the minute's one is used.
  const soon = await resend();
  fits('workspaces.sales.receipt.resend.create', soon, 429);
  const wait = (soon.body as { retryAfter: number }).retryAfter;
  assert.ok(wait >= 1 && wait <= 60, String(wait));
  // Three sent an hour ago: the fourth in a day waits hours, not a minute.
  await call('POST', '/e2e/order', {
    body: { orderId: paid.order._id, receiptSends: 3 },
  });
  const day = await resend();
  fits('workspaces.sales.receipt.resend.create', day, 429);
  assert.ok((day.body as { retryAfter: number }).retryAfter > 60);
  // An order never paid has no receipt.
  const left = (await checkout(id, { email: 'left@example.com' }))
    .body as Checkout;
  selling.finishCheckout(left.order._id, false);
  fits(
    'workspaces.sales.receipt.resend.create',
    await resend(left.order._id),
    404
  );
  // Buildbase down.
  await call('POST', '/e2e/order', {
    body: { orderId: paid.order._id, receiptDown: true },
  });
  assert.equal((await resend()).status, 502);
  // Before the selling release there is no such route.
  await call('POST', '/e2e/old-platform', { body: { workspaceId, on: true } });
  assert.equal((await resend()).status, 404);
  // No email is kept in the log.
  const calls = (await call('GET', '/e2e/calls', {
    query: `workspaceId=${workspaceId}`,
  })) as { body: unknown[] };
  assert.ok(!JSON.stringify(calls.body).includes('@example.com'));
});

test('one order by its id, for the org’s key only (#279)', async () => {
  const { workspaceId, id } = await shop({ title: 'Sold pack', amount: 1200 });
  const { order } = (await checkout(id)).body as Checkout;
  selling.finishCheckout(order._id, true);
  const path = `/api/v1/server/commerce/orders/${order._id}`;
  const key = { headers: { authorization: `Bearer ${API_TOKEN}` } };
  const answer = await call('GET', path, key);
  fits('server.commerce.orders.get', answer, 200);
  const body = answer.body as {
    paymentStatus: string;
    buyer: { email: string };
    seller: { subject: unknown };
  };
  assert.equal(body.paymentStatus, 'paid');
  assert.equal(body.buyer.email, 'buyer@example.com');
  assert.deepEqual(body.seller.subject, { type: 'workspace', id: workspaceId });

  assert.equal((await call('GET', path, { headers: session })).status, 401);
  fits(
    'server.commerce.orders.get',
    await call('GET', `/api/v1/server/commerce/orders/${'f'.repeat(24)}`, key),
    404
  );
});

test('open checkouts end before a page is deleted, unless it sold', async () => {
  const { workspaceId, id } = await shop({ title: 'A pack', amount: 1200 });
  const path = `/api/v1/public/workspaces/${workspaceId}/selling/stop-unsold`;
  const operation = 'workspaces.selling.stopUnsold.create';
  await checkout(id);
  const ended = await call('POST', path, { headers: session });
  fits(operation, ended, 200);
  assert.deepEqual(ended.body, { sold: false, ended: 1 });
  // Safe to ask again.
  const again = await call('POST', path, { headers: session });
  assert.deepEqual(again.body, { sold: false, ended: 0 });
  const { order } = (await checkout(id)).body as Checkout;
  selling.finishCheckout(order._id, true);
  fits(operation, await call('POST', path, { headers: session }), 409);
  await call('POST', '/e2e/stop-unsold', {
    body: { workspaceId, answer: 'busy' },
  });
  fits(operation, await call('POST', path, { headers: session }), 502);
});

test('recorded dev answers fit the contract and the stand-in matches them', () => {
  const dir = join(fileURLToPath(new URL('.', import.meta.url)), 'fixtures');
  const files = existsSync(dir)
    ? readdirSync(dir).filter((name) => name.endsWith('.json'))
    : [];
  // None until phase 0: the contract alone is the check until then.
  for (const name of files) {
    const [, operation, status] = name.match(/^(.+)\.(\d{3})\.json$/) ?? [];
    assert.ok(operation in OPERATIONS, `${name} names a known operation`);
    const answers: Partial<Record<number, unknown>> =
      OPERATIONS[operation as OperationId].answers;
    const schema = answers[Number(status)];
    assert.ok(schema, `${name}: ${status} is in the contract`);
    const recorded: unknown = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    assert.deepEqual(
      schemaProblems(schema as Parameters<typeof schemaProblems>[0], recorded),
      [],
      `${name} fits the contract`
    );
    assert.doesNotMatch(
      JSON.stringify(recorded),
      /@(?!example\.com)[\w-]+\.[a-z]{2,}/i,
      `${name} has no real email`
    );
    const ours = seen.get(`${operation}.${status}`);
    assert.ok(
      ours !== undefined,
      `the stand-in answers ${operation} ${status}`
    );
    assert.deepEqual(
      shapeDifferences(ours, recorded),
      [],
      `the stand-in answers ${operation} ${status} as recorded`
    );
  }
});

test('the fee rule (#198): Buildbase’s shape, switched per workspace, and named by e2e.env’s versions', async () => {
  const workspaceId = 'wsfeerule';
  const read = async () => {
    const answer = await call(
      'GET',
      `/api/v1/public/workspaces/${workspaceId}/selling`
    );
    fits('workspaces.selling.list', answer, 200);
    return (answer.body as { selling: { feeRule: unknown } }).selling.feeRule;
  };
  assert.deepEqual(readFeeRule(await read()), MADE_UP_FEE_RULES.now);
  assert.equal(
    (await call('POST', '/e2e/fee-rule', { body: { workspaceId, rule: 'x' } }))
      .status,
    400
  );
  await call('POST', '/e2e/fee-rule', {
    body: { workspaceId, rule: 'raised' },
  });
  assert.deepEqual(readFeeRule(await read()), MADE_UP_FEE_RULES.raised);
  // Another workspace still reads the first.
  const other = await call('GET', '/api/v1/public/workspaces/wsother/selling');
  assert.deepEqual(
    (other.body as { selling: { feeRule: unknown } }).selling.feeRule,
    MADE_UP_FEE_RULES.now
  );

  // e2e/e2e.env's made-up versions read, and name these two rules.
  const env = readFileSync(
    join(fileURLToPath(new URL('.', import.meta.url)), '../../../e2e/e2e.env'),
    'utf8'
  );
  const setting = env.match(/^SELLER_TERMS_VERSIONS='(.+)'$/m)?.[1];
  assert.ok(setting, 'e2e.env lists SELLER_TERMS_VERSIONS');
  const versions = sellerTermsVersions({ SELLER_TERMS_VERSIONS: setting });
  assert.deepEqual(
    versions.map((one) => one.feeRuleHash),
    [
      await feeRuleHash(MADE_UP_FEE_RULES.now),
      await feeRuleHash(MADE_UP_FEE_RULES.raised),
    ]
  );
});

test('the Seller terms doc (#187): only with the org key, and its body is e2e.env’s e2e-1 text', async () => {
  const doc = (headers: Record<string, string>) =>
    selling.route('GET', '/api/docs/path', {
      headers,
      query: new URLSearchParams({ path: 'legal/seller-terms' }),
    });
  assert.equal((await doc({}))?.status, 401);
  const answer = await doc({ authorization: `Bearer ${API_TOKEN}` });
  assert.equal(answer?.status, 200);
  const markdown = await sellerTermsDoc({
    serverUrl: 'https://stand-in.example',
    token: API_TOKEN,
    fetchFn: async () => Response.json(answer?.body),
  })();
  assert.equal(markdown, MADE_UP_SELLER_TERMS);
  const env = readFileSync(
    join(fileURLToPath(new URL('.', import.meta.url)), '../../../e2e/e2e.env'),
    'utf8'
  );
  const setting = env.match(/^SELLER_TERMS_VERSIONS='(.+)'$/m)?.[1];
  const versions = sellerTermsVersions({ SELLER_TERMS_VERSIONS: setting });
  const shown = await shownTerms(
    markdown,
    versions,
    new Date('2026-06-01T00:00:00Z')
  );
  assert.equal(shown.state, 'ready');
  assert.equal(shown.version, 'e2e-1');
});

test('a sale’s parcels are made and moved by its seller, and its line follows them (#401)', async () => {
  const { id, workspaceId } = await shop({
    title: 'Made-up shirt',
    typeKey: 'physical',
    content: 'none',
    variants: [{ id: 'one', amount: 2100, stock: 3 }],
  });
  await call('POST', '/e2e/shipping', {
    body: { workspaceId, rates: [{ name: 'Post', amount: 500 }] },
  });
  const bought = (await checkout(id, { variantId: 'one', buyerCountry: 'US' }))
    .body as Checkout;
  const sales = `/api/v1/public/workspaces/${workspaceId}/sales`;
  const path = `${sales}/${bought.order._id}/shipments`;
  assert.equal((await call('POST', path)).status, 422);
  selling.finishCheckout(bought.order._id, true);
  const listed = async () => {
    const answer = await call('GET', sales);
    fits('workspaces.sales.list', answer, 200);
    const [order] = (
      answer.body as {
        docs: { shipments?: unknown; lines: { fulfilment: string }[] }[];
      }
    ).docs;
    assert.equal(order.shipments, undefined);
    return order.lines[0].fulfilment;
  };
  assert.equal(await listed(), 'due');
  const made = await call('POST', path, {
    body: { provider: 'manual', carrier: 'USPS', trackingNumber: null },
  });
  assert.equal(made.status, 201);
  const { shipment } = made.body as {
    shipment: { id: string; status: string };
  };
  assert.equal(shipment.status, 'label_created');
  assert.equal(await listed(), 'due');
  const move = (status: string) =>
    call('POST', `${path}/${shipment.id}/status`, { body: { status } });
  assert.equal((await move('in_transit')).status, 200);
  assert.equal(await listed(), 'in_progress');
  await move('delivered');
  assert.equal(await listed(), 'fulfilled');
  // Another page's order isn't there.
  const other = await shop();
  assert.equal(
    (await call('GET', path.replace(workspaceId, other.workspaceId))).status,
    404
  );
});

test('who sells (#1554): asked only once turned on, checked, kept and stamped on the order paid', async () => {
  const { workspaceId, id } = await shop({ title: 'Made-up pack' });
  const save = (body: unknown, manager?: () => Answer | undefined) =>
    selling.route(
      'PUT',
      `/api/v1/public/workspaces/${workspaceId}/selling/contact`,
      {
        headers: session,
        query: new URLSearchParams(),
        body: async () => body,
        member: () => undefined,
        manager,
      }
    ) as Promise<Answer>;
  const read = async () =>
    (await call('GET', `/api/v1/public/workspaces/${workspaceId}/selling`))
      .body as { selling: { needsSellerDetails?: boolean } };
  const details = {
    legalName: 'Made Up Person',
    business: false,
    address: '1 Made Up Road',
  };
  // Off, as Buildbase's setting is today: not asked, and nothing to save.
  assert.equal((await read()).selling.needsSellerDetails, undefined);
  fits('workspaces.selling.contact.update', await save(details), 404);
  // A paid order then carries nothing new.
  const before = (await checkout(id)).body as Checkout;
  selling.finishCheckout(before.order._id, true);
  const guest = (order: string, token: string) =>
    call('GET', `/api/v1/guest/${STAND_IN_ORG}/orders/${order}`, {
      headers: { 'x-order-token': token },
    });
  const earlier = (await guest(before.order._id, before.token)).body as {
    order: { sellerAtSale?: unknown };
  };
  assert.equal(earlier.order.sellerAtSale, undefined);

  await call('POST', '/e2e/seller-details', {
    body: { workspaceId, on: true },
  });
  assert.equal((await read()).selling.needsSellerDetails, true);
  // A role without workspace:selling:manage is refused.
  const refused = await save(details, () => ({
    status: 403,
    body: { message: 'Not allowed' },
  }));
  assert.equal(refused.status, 403);
  // Bad input: the SDK's limits.
  const short = await save({ ...details, legalName: 'A' });
  fits('workspaces.selling.contact.update', short, 422);
  assert.deepEqual((short.body as { fields: string[] }).fields, ['legalName']);
  const long = await save({ ...details, address: 'a'.repeat(301) });
  fits('workspaces.selling.contact.update', long, 422);
  assert.deepEqual((long.body as { fields: string[] }).fields, ['address']);
  // Down: 502, nothing kept.
  await call('POST', '/e2e/seller-details', {
    body: { workspaceId, down: true },
  });
  assert.equal((await save(details)).status, 502);
  await call('POST', '/e2e/seller-details', {
    body: { workspaceId, down: false },
  });
  // Saved, and saved again the same: the same details.
  const saved = await save(details);
  fits('workspaces.selling.contact.update', saved, 200);
  assert.deepEqual(saved.body, details);
  assert.deepEqual((await save(details)).body, details);
  const back = (
    await call('GET', '/e2e/seller-details', {
      query: `workspaceId=${workspaceId}`,
    })
  ).body as { asked: boolean; details: unknown; saves: number };
  assert.deepEqual(back, { asked: true, details, saves: 2 });
  // What's left out stays as it was.
  assert.deepEqual((await save({ legalName: 'Made Up Studio' })).body, {
    ...details,
    legalName: 'Made Up Studio',
  });
  // The order paid now names who sold it that day; a later change
  // doesn't touch it.
  const after = (await checkout(id)).body as Checkout;
  selling.finishCheckout(after.order._id, true);
  await save({ legalName: 'Made Up Later' });
  const paid = (await guest(after.order._id, after.token)).body as {
    order: { sellerAtSale?: { legalName: string; address: string } };
  };
  assert.equal(paid.order.sellerAtSale?.legalName, 'Made Up Studio');
  assert.equal(paid.order.sellerAtSale?.address, '1 Made Up Road');
  // The log names the workspace, never the details.
  const calls = JSON.stringify(
    (await call('GET', '/e2e/calls', { query: `workspaceId=${workspaceId}` }))
      .body
  );
  assert.equal(calls.includes('Made Up'), false);
  assert.match(calls, /save-seller-details/);
});

test('the creator’s calendar and meeting links read as Buildbase answers them (#265)', async () => {
  const { workspaceId } = await shop();
  const path = `/api/v1/public/workspaces/${workspaceId}/calendar-sync`;
  fits('workspaces.calendarSync.list', await call('GET', path), 200);
  // Nothing can be connected until a test says so.
  const returnUrl = 'http://localhost:3100/back?tab=1';
  const connect = () =>
    call('POST', `${path}/google/connect`, { body: { returnUrl } });
  assert.equal((await connect()).status, 409);
  await call('POST', '/e2e/calendar-sync', {
    body: { workspaceId, available: { google: true } },
  });
  assert.deepEqual((await connect()).body, {
    url: `${returnUrl}&calendar_sync=connected`,
  });
  await call('PATCH', `${path}/google`, { body: { readBusy: false } });
  const now = await call('GET', path);
  fits('workspaces.calendarSync.list', now, 200);
  const { connections } = now.body as {
    connections: { readBusy: boolean; writeEvents: boolean }[];
  };
  assert.deepEqual(
    connections.map((one) => [one.readBusy, one.writeEvents]),
    [[false, true]]
  );

  const save = (body: unknown) => call('PUT', `${path}/meeting`, { body });
  const saved = await save({
    provider: 'link',
    linkUrl: 'https://meet.example.com/room',
  });
  fits('workspaces.calendarSync.meeting.update', saved, 200);
  const refused = await save({ provider: 'link', linkUrl: null });
  fits('workspaces.calendarSync.meeting.update', refused, 422);
  await call('DELETE', `${path}/google`);
  assert.equal((await call('DELETE', `${path}/google`)).status, 404);
});
