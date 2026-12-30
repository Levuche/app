// Refund when two people refund one order (#1553): every refund says what
// the sheet showed as refunded, and a race refunds nothing more and says
// what is refunded and left now. Run with `npm test`. Every id and amount
// is made up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type RefundAsk,
  refundOnePayment,
  refundWhatIsLeft,
} from './refund-race.ts';
import { readSaleDetail, type SaleDetail } from './sales.ts';

const id = (n: number) => n.toString(16).padStart(24, '0');

/** A SaleView as Buildbase answers it; made up. */
const sale = (over: Record<string, unknown> = {}) => ({
  _id: id(1),
  checkout: 'complete',
  paymentStatus: 'paid',
  buyer: { type: 'guest', email: 'buyer@example.com', name: 'Test Buyer' },
  currency: 'USD',
  total: 1200,
  refunded: 0,
  lines: [{ itemId: id(5), itemTitle: 'Test wallpapers' }],
  paidAt: '2026-12-08T04:00:00.000Z',
  appFee: 48,
  sellerAmount: 1152,
  ...over,
});

/** A service paid in two parts (#395); made up. */
const inParts = (over: Record<string, unknown> = {}) =>
  sale({
    total: 4200,
    partPlan: { kind: 'deposit' },
    parts: [
      { index: 0, amount: 2100, status: 'paid' },
      { index: 1, amount: 2100, status: 'paid' },
    ],
    payments: [
      { id: id(21), amount: 2100, refunded: 0 },
      { id: id(22), amount: 2100, refunded: 0 },
    ],
    ...over,
  });

const shown = (body: unknown): SaleDetail => {
  const detail = readSaleDetail(body);
  assert.ok(detail);
  return detail;
};

type Sale = ReturnType<typeof sale>;

/** A made-up Buildbase: answers each ask in turn, and keeps what it was asked. */
function buildbase(answers: (Sale | null)[], reads: (Sale | null)[] = []) {
  const asked: RefundAsk[] = [];
  let read = 0;
  return {
    asked,
    reads: () => read,
    refund: async (ask: RefundAsk) => {
      asked.push(ask);
      return answers.shift() ?? null;
    },
    read: async () => {
      read += 1;
      return reads.shift() ?? null;
    },
  };
}

test('a refund says what the sheet showed as refunded, and goes through', async () => {
  const refunded = sale({ paymentStatus: 'refunded', refunded: 1200 });
  const bb = buildbase([refunded]);
  const run = await refundWhatIsLeft({
    shown: shown(sale()),
    reason: 'Asked for it',
    refund: bb.refund,
    read: bb.read,
  });
  assert.deepEqual(bb.asked, [{ reason: 'Asked for it', seenRefunded: 0 }]);
  assert.deepEqual(run, { last: refunded, raced: null, done: true });
  // Nothing to read again when it went through.
  assert.equal(bb.reads(), 0);
});

test('an order refunded in part before says so on the next refund', async () => {
  const before = sale({ paymentStatus: 'partially_refunded', refunded: 200 });
  const bb = buildbase([sale({ paymentStatus: 'refunded', refunded: 1200 })]);
  await refundWhatIsLeft({ shown: shown(before), ...bb });
  assert.deepEqual(bb.asked, [{ seenRefunded: 200 }]);
});

test('somebody refunded meanwhile: nothing more, and what is refunded and left now', async () => {
  // The sheet showed nothing refunded; another admin sent 500 back
  // meanwhile, so Buildbase refused (409 ORDER_STATE_CONFLICT) and the
  // hook answered null.
  const now = sale({ paymentStatus: 'partially_refunded', refunded: 500 });
  const bb = buildbase([null], [now]);
  const run = await refundWhatIsLeft({ shown: shown(sale()), ...bb });
  assert.equal(bb.asked.length, 1);
  assert.equal(bb.reads(), 1);
  assert.deepEqual(run, {
    last: now,
    raced: { refunded: 500, left: 700 },
    done: false,
  });
});

test('somebody refunded all of it meanwhile: nothing is left', async () => {
  const now = sale({ paymentStatus: 'refunded', refunded: 1200 });
  const bb = buildbase([null], [now]);
  const run = await refundWhatIsLeft({ shown: shown(sale()), ...bb });
  assert.deepEqual(run.raced, { refunded: 1200, left: 0 });
});

test('a refusal that is no race keeps the reason the hook gives', async () => {
  // Stripe made no refund: the order reads as it was.
  const bb = buildbase([null], [sale()]);
  const run = await refundWhatIsLeft({ shown: shown(sale()), ...bb });
  assert.equal(run.raced, null);
  assert.equal(run.done, false);
});

test('Buildbase down: refused, and the order can’t be read again either', async () => {
  const bb = buildbase([null], [null]);
  const run = await refundWhatIsLeft({ shown: shown(sale()), ...bb });
  assert.deepEqual(run, { last: null, raced: null, done: false });
});

test('an order in parts goes back one payment at a time, each step seeing the last', async () => {
  const half = inParts({
    paymentStatus: 'partially_refunded',
    refunded: 2100,
    payments: [
      { id: id(21), amount: 2100, refunded: 2100 },
      { id: id(22), amount: 2100, refunded: 0 },
    ],
  });
  const all = inParts({
    paymentStatus: 'refunded',
    refunded: 4200,
    payments: [
      { id: id(21), amount: 2100, refunded: 2100 },
      { id: id(22), amount: 2100, refunded: 2100 },
    ],
  });
  // The list leaves payments out: the sheet's order has none.
  const listed = shown(inParts({ payments: undefined }));
  const bb = buildbase([half, all], [inParts()]);
  const run = await refundWhatIsLeft({ shown: listed, ...bb });
  assert.deepEqual(bb.asked, [
    { paymentId: id(21), seenRefunded: 0 },
    { paymentId: id(22), seenRefunded: 2100 },
  ]);
  assert.deepEqual(run, { last: all, raced: null, done: true });
});

test('an order in parts somebody refunded before the press: nothing is asked', async () => {
  const listed = shown(inParts({ payments: undefined }));
  const meanwhile = inParts({
    paymentStatus: 'partially_refunded',
    refunded: 2100,
    payments: [
      { id: id(21), amount: 2100, refunded: 2100 },
      { id: id(22), amount: 2100, refunded: 0 },
    ],
  });
  const bb = buildbase([], [meanwhile]);
  const run = await refundWhatIsLeft({ shown: listed, ...bb });
  assert.deepEqual(bb.asked, []);
  assert.deepEqual(run.raced, { refunded: 2100, left: 2100 });
});

test('an order in parts that can’t be read asks for no refund', async () => {
  const bb = buildbase([], [null]);
  const run = await refundWhatIsLeft({
    shown: shown(inParts({ payments: undefined })),
    ...bb,
  });
  assert.deepEqual(bb.asked, []);
  assert.deepEqual(run, { last: null, raced: null, done: false });
});

test('the second payment raced: the first stays refunded, and the sheet says what is left', async () => {
  const half = inParts({
    paymentStatus: 'partially_refunded',
    refunded: 2100,
    payments: [
      { id: id(21), amount: 2100, refunded: 2100 },
      { id: id(22), amount: 2100, refunded: 0 },
    ],
  });
  // Somebody refunded 1000 of the rest between the two steps.
  const now = inParts({
    paymentStatus: 'partially_refunded',
    refunded: 3100,
    payments: [
      { id: id(21), amount: 2100, refunded: 2100 },
      { id: id(22), amount: 2100, refunded: 1000 },
    ],
  });
  const bb = buildbase([half, null], [inParts(), now]);
  const run = await refundWhatIsLeft({
    shown: shown(inParts({ payments: undefined })),
    ...bb,
  });
  assert.equal(bb.asked.length, 2);
  assert.deepEqual(run, {
    last: now,
    raced: { refunded: 3100, left: 1100 },
    done: false,
  });
});

test('a second press on the same sheet is a duplicate Buildbase refuses as a race', async () => {
  // The first press went through; the sheet still says nothing refunded
  // (an old tab): the same refund again is refused, never sent twice.
  const done = sale({ paymentStatus: 'refunded', refunded: 1200 });
  const bb = buildbase([null], [done]);
  const run = await refundWhatIsLeft({ shown: shown(sale()), ...bb });
  assert.deepEqual(bb.asked, [{ seenRefunded: 0 }]);
  assert.deepEqual(run.raced, { refunded: 1200, left: 0 });
});

test('a membership gives back the payment the sheet showed, or none', async () => {
  const month = (n: number, at: string, refunded = 0) => ({
    id: id(n),
    kind: n === 21 ? 'full' : 'renewal',
    amount: 1200,
    refunded,
    paidAt: `2027-0${at}-08T04:00:00.000Z`,
  });
  const member = (...payments: object[]) =>
    sale({ subscriptionId: id(9), payments });
  const [jan, feb] = [month(21, '1'), month(22, '2')];
  const after = member(jan, month(22, '2', 1200));
  const bb = buildbase([after], [member(jan, feb)]);
  const run = await refundWhatIsLeft({ shown: shown(member(jan, feb)), ...bb });
  assert.deepEqual(bb.asked, [{ paymentId: id(22), seenRefunded: 0 }]);
  assert.equal(run.done, true);
  // It renewed while the sheet was open: March isn't what was pressed for.
  const later = buildbase([after], [member(jan, feb, month(23, '3'))]);
  const none = await refundWhatIsLeft({
    shown: shown(member(jan, feb)),
    ...later,
  });
  assert.deepEqual(later.asked, []);
  assert.deepEqual([none.done, none.raced], [false, null]);
  // So is a move to another tier: it adds money the press didn't name.
  const move = { ...month(24, '2'), kind: 'change', amount: 300 };
  const moved = buildbase([after], [member(jan, feb, move)]);
  await refundWhatIsLeft({ shown: shown(member(jan, feb)), ...moved });
  assert.deepEqual(moved.asked, []);
  // Shown with the move, both go back: the month, which ends it, last.
  const both = buildbase(
    [
      sale({
        subscriptionId: id(9),
        refunded: 300,
        payments: [jan, feb, { ...move, refunded: 300 }],
      }),
      sale({
        subscriptionId: id(9),
        refunded: 1500,
        payments: [jan, month(22, '2', 1200), { ...move, refunded: 300 }],
      }),
    ],
    [member(jan, feb, move)]
  );
  const all = await refundWhatIsLeft({
    shown: shown(member(jan, feb, move)),
    ...both,
  });
  assert.deepEqual(both.asked, [
    { paymentId: id(24), seenRefunded: 0 },
    { paymentId: id(22), seenRefunded: 300 },
  ]);
  assert.equal(all.done, true);
});

test('one payment of a membership goes back alone, as the sheet showed it', async () => {
  const pay = (n: number, kind: string, at: string, refunded = 0) => ({
    id: id(n),
    kind,
    amount: 1200,
    refunded,
    paidAt: `2027-0${at}-08T04:00:00.000Z`,
  });
  const [jan, feb, mar] = [
    pay(21, 'full', '1'),
    pay(22, 'renewal', '2'),
    pay(23, 'renewal', '3'),
  ];
  const member = (payments: object[], refunded = 0) =>
    sale({ subscriptionId: id(9), payments, refunded });
  const seen = member([jan, feb, mar]);
  const ask = (
    bb: ReturnType<typeof buildbase>,
    paymentId: string,
    now = seen
  ) =>
    refundOnePayment({
      shown: shown(now),
      paymentId,
      reason: 'Asked for it',
      ...bb,
    });
  const after = member([jan, pay(22, 'renewal', '2', 1200), mar], 1200);
  const bb = buildbase([after], [seen]);
  assert.deepEqual(await ask(bb, id(22)), {
    last: after,
    raced: null,
    done: true,
  });
  assert.deepEqual(bb.asked, [
    { paymentId: id(22), reason: 'Asked for it', seenRefunded: 0 },
  ]);
  // Somebody refunded meanwhile: nothing more, and what's left now.
  const raced = buildbase([after], [after]);
  const told = await ask(raced, id(22));
  assert.deepEqual(raced.asked, []);
  assert.deepEqual([told.done, told.raced?.refunded], [false, 1200]);
  // It renewed meanwhile: March no longer is what keeps it open.
  const later = buildbase(
    [after],
    [member([jan, feb, mar, pay(24, 'renewal', '4')])]
  );
  assert.equal((await ask(later, id(23))).done, false);
  assert.deepEqual(later.asked, []);
  // Refused, can't be read, or no payment of it: said, and nothing sent twice.
  const refused = buildbase([null], [seen, seen]);
  assert.deepEqual(await ask(refused, id(22)), {
    last: seen,
    raced: null,
    done: false,
  });
  assert.equal(refused.asked.length, 1);
  for (const [reads, one] of [
    [[null], id(22)],
    [[seen], id(77)],
  ] as const) {
    const none = buildbase([after], [...reads]);
    assert.equal((await ask(none, one)).done, false);
    assert.deepEqual(none.asked, []);
  }
});
