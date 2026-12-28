// A creator's discount codes (#263): names, terms and what a buyer is told.
// Every id and code here is made up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cleanCode,
  type CodeCoupon,
  type CodeDraft,
  codeIn,
  codeInput,
  codeProblems,
  codeRefusedAt,
  codeStart,
  changedTerms,
  codesUntil,
  codeTerms,
  codeTyped,
  draftOfCode,
  fullCode,
  leastCharge,
  linksOf,
  saleTakesCode,
  newCodeDraft,
  NO_END,
  orderCode,
  readAllCodes,
  readCodeCheck,
  shownCode,
  standingOfCode,
  withCode,
  withoutCode,
} from './codes.ts';

const SITE = '3f2a9c41-7be0-4d58-9a1c-0c5e7f1b2d34';
const NOW = Date.parse('2027-01-10T12:00:00.000Z');
const coupon = (over: Partial<CodeCoupon> = {}): CodeCoupon => ({
  _id: 'c'.repeat(24),
  code: fullCode(SITE, 'SUMMER'),
  kind: 'percent',
  percentBps: 2000,
  amount: null,
  currency: null,
  maxRedemptions: null,
  perBuyerOnce: true,
  startsAt: null,
  endsAt: null,
  itemIds: [],
  active: true,
  redeemed: 0,
  ...over,
});
const draft = (over: Partial<CodeDraft> = {}): CodeDraft => ({
  ...newCodeDraft('usd'),
  code: 'summer',
  ...over,
});

test('two pages can have the same code, and nobody sees how it’s kept', () => {
  const other = fullCode('9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', 'SUMMER');
  assert.notEqual(fullCode(SITE, 'SUMMER'), other);
  assert.equal(shownCode(fullCode(SITE, 'SUMMER')), 'SUMMER');
  assert.equal(shownCode(other), 'SUMMER');
  // The longest one still fits what Buildbase takes: 32 of these characters.
  const longest = fullCode(SITE, 'A'.repeat(20));
  assert.match(longest, /^[A-Z0-9_-]{3,32}$/);
  assert.match(codeStart(SITE), /^[A-Z0-9]{10}-$/);
  assert.equal(codeStart(SITE), codeStart(SITE.toUpperCase()));
  // One a creator made to look like a start keeps its own words.
  const tricky = 'ABCDEFGHJK-10';
  assert.equal(shownCode(fullCode(SITE, tricky)), tricky);
  assert.equal(shownCode(undefined), '');
});

test('a code is read as people type it, and nothing else is one', () => {
  assert.equal(cleanCode(' sum mer '), 'SUMMER');
  assert.equal(cleanCode('maya-10_off'), 'MAYA-10_OFF');
  for (const bad of ['', 'ab', '-ABC', 'a'.repeat(21), 'café10', '<b>x', 5])
    assert.equal(cleanCode(bad), '', String(bad));
  assert.equal(codeTyped('  café10 '), 'café10');
  assert.equal(codeTyped(null), '');
});

test('a new code is what Buildbase takes, and never makes a sale free', () => {
  assert.deepEqual(codeProblems(draft(), { now: NOW }), []);
  assert.deepEqual(codeInput(draft({ percent: '25%', uses: '50' }), SITE), {
    code: fullCode(SITE, 'SUMMER'),
    kind: 'percent',
    percentBps: 2500,
    itemIds: [],
    maxRedemptions: 50,
    perBuyerOnce: true,
    startsAt: null,
    endsAt: null,
    active: true,
  });
  const off = (amount: string, currency = 'usd') =>
    codeTerms(draft({ kind: 'amount', amount, currency })) as {
      amount?: number;
      currency?: string;
      minSubtotal?: number;
    };
  assert.equal(off('5').amount, 500);
  assert.equal(off('5').currency, 'usd');
  assert.equal(off('5').minSubtotal, 500 + leastCharge('usd'));
  assert.equal(off('900', 'jpy').amount, 900);
});

test('what’s wrong with a draft is said in the form’s order', () => {
  const bad = draft({
    code: 'no',
    percent: '100',
    items: 'some',
    uses: '1.5',
    endsAt: '2020-01-01T10:00',
  });
  assert.deepEqual(codeProblems(bad, { now: NOW }), [
    'code',
    'percent',
    'items',
    'uses',
    'ends',
  ]);
  for (const percent of ['0', '100', '12.5', '-5', 'ten', ''])
    assert.deepEqual(codeProblems(draft({ percent }), { now: NOW }), [
      'percent',
    ]);
  for (const amount of ['0', '', 'five', '1.234'])
    assert.deepEqual(
      codeProblems(draft({ kind: 'amount', amount }), { now: NOW }),
      ['amount']
    );
  assert.deepEqual(codeProblems(draft(), { now: NOW, taken: ['SUMMER'] }), [
    'taken',
  ]);
  // An end before the start, though both are still to come.
  assert.deepEqual(
    codeProblems(
      draft({ startsAt: '2030-05-02T10:00', endsAt: '2030-05-01T10:00' }),
      { now: NOW }
    ),
    ['ends']
  );
});

test('a code opened to change reads back as it was made', () => {
  const made = codeInput(
    draft({
      kind: 'amount',
      amount: '7.50',
      items: 'some',
      itemIds: ['a'.repeat(24)],
      uses: '3',
      once: false,
      startsAt: '2030-05-01T10:30',
      endsAt: '2030-06-01T23:59',
    }),
    SITE
  );
  const read = draftOfCode(coupon({ percentBps: null, ...made }), 'eur');
  assert.deepEqual(codeInput(read, SITE), made);
  assert.equal(read.currency, 'usd');
  assert.equal(draftOfCode(coupon(), 'eur').percent, '20');
});

test('where a code stands, and until when buyers are asked for one', () => {
  const past = '2027-01-01T00:00:00.000Z';
  const soon = '2027-02-01T00:00:00.000Z';
  const later = '2027-03-01T00:00:00.000Z';
  const stands = (over: Partial<CodeCoupon>) =>
    standingOfCode(coupon(over), NOW);
  assert.equal(stands({}), 'active');
  assert.equal(stands({ active: false }), 'off');
  assert.equal(stands({ endsAt: past }), 'ended');
  assert.equal(stands({ startsAt: soon }), 'scheduled');
  assert.equal(stands({ maxRedemptions: 2, redeemed: 2 }), 'used-up');
  assert.equal(codesUntil([], NOW), null);
  assert.equal(
    codesUntil([coupon({ active: false }), coupon({ endsAt: past })], NOW),
    null
  );
  assert.equal(
    codesUntil(
      [coupon({ endsAt: soon }), coupon({ startsAt: soon, endsAt: later })],
      NOW
    ),
    later
  );
  assert.equal(codesUntil([coupon({ endsAt: soon }), coupon()], NOW), NO_END);
  // Its last use may only be held by a buyer who never pays.
  assert.equal(
    codesUntil([coupon({ maxRedemptions: 1, redeemed: 1, endsAt: soon })], NOW),
    soon
  );
});

test('only what changed about a code is sent', () => {
  const kept = coupon({
    startsAt: '2027-01-01T10:20:30.000Z',
    maxRedemptions: 50,
  });
  const as = (over: Partial<CodeDraft>) => ({
    ...draftOfCode(kept, 'usd'),
    ...over,
  });
  assert.deepEqual(changedTerms(kept, as({})), {});
  assert.deepEqual(changedTerms(kept, as({ percent: '15' })), {
    percentBps: 1500,
  });
  assert.deepEqual(changedTerms(kept, as({ uses: '' })), {
    maxRedemptions: null,
  });
  const five = coupon({
    kind: 'amount',
    percentBps: null,
    amount: 500,
    currency: 'usd',
  });
  assert.deepEqual(
    changedTerms(five, { ...draftOfCode(five, 'eur'), amount: '6' }),
    { amount: 600, currency: 'usd', minSubtotal: 650 }
  );
});

test('every code is read, however many there are', async () => {
  const all = Array.from({ length: 230 }, (_, n) =>
    coupon({ _id: String(n).padStart(24, '0') })
  );
  const read = await readAllCodes(
    {
      list: async (_workspace, { page, limit }) => ({
        docs: [...all.slice((page - 1) * limit, page * limit), { bad: true }],
        hasNextPage: page * limit < all.length,
      }),
    },
    'ws'
  );
  assert.equal(read.length, 230);
});

const LINE = {
  itemId: 'a'.repeat(24),
  variantId: 'v',
  priceId: 'p',
  amount: 1000,
  quantity: 2,
  currency: 'usd',
};

test('what a code comes to, or why it can’t be used', () => {
  const read = (body: unknown) => readCodeCheck(body, LINE);
  assert.deepEqual(read({ problem: null, discount: 400, currency: 'usd' }), {
    off: 400,
    before: 2000,
    pay: 1600,
    currency: 'usd',
  });
  // Less than a card can be charged, or nothing at all.
  for (const discount of [1951, 2000])
    assert.deepEqual(read({ problem: null, discount, currency: 'usd' }), {
      refusal: 'too-much',
    });
  for (const [problem, refusal] of [
    ['coupon_unknown', 'unknown'],
    ['coupon_inactive', 'unknown'],
    ['coupon_expired', 'ended'],
    ['coupon_not_started', 'not-started'],
    ['coupon_used_up', 'used-up'],
    ['coupon_used_by_you', 'used-by-you'],
    ['coupon_not_these_items', 'other-product'],
    ['coupon_min_subtotal', 'too-much'],
    ['something_new', 'unknown'],
  ])
    assert.deepEqual(read({ problem, discount: 0 }), { refusal }, problem);
  for (const not of [null, 'no', {}, { discount: -1 }, { discount: 1.5 }])
    assert.equal(read(not), null);
  assert.equal(
    codeRefusedAt([{ path: 'couponCode', code: 'coupon_used_by_you' }]),
    'used-by-you'
  );
  assert.equal(codeRefusedAt([{ path: 'email' }]), null);
});

test('the same form is the same press, however its code is written', () => {
  const form = new FormData();
  for (const [name, value] of [
    ['name', 'Ana'],
    ['code', 'summer'],
    ['code_seen', '800'],
    ['code_check', '1'],
  ])
    form.append(name, value);
  assert.deepEqual([...withoutCode(form)], [['name', 'Ana']]);
});

test('a code goes in an address and comes out again', () => {
  assert.equal(withCode('/buy/b1', 'MAYA-10'), '/buy/b1?code=MAYA-10');
  assert.equal(
    withCode('/buy/b1?ref=FAN', 'MAYA'),
    '/buy/b1?ref=FAN&code=MAYA'
  );
  assert.equal(withCode('/buy/b1', ''), '/buy/b1');
  assert.equal(codeIn('/buy/b1?ref=FAN&code=MAYA'), 'MAYA');
  assert.equal(codeIn('/buy/b1'), undefined);
  const links = [
    { itemId: 'a', title: 'A', url: 'x' },
    { itemId: 'b', title: 'B', url: 'y' },
  ];
  assert.deepEqual(linksOf({ itemIds: ['b'] }, links), [links[1]]);
  assert.equal(linksOf({ itemIds: [] }, links).length, 2);
  // One product in two sections is one link.
  assert.deepEqual(
    linksOf({ itemIds: [] }, [...links, { ...links[0], url: 'z' }]),
    links
  );
});

test('an order names its code as the buyer typed it', () => {
  assert.deepEqual(
    orderCode({ coupon: { code: fullCode(SITE, 'SUMMER'), discount: 200 } }),
    { code: 'SUMMER', off: 200 }
  );
  assert.equal(orderCode({ coupon: null }), null);
  assert.equal(orderCode({ coupon: { code: 'X', discount: 0 } }), null);
});

test('what a section sells takes a code only with one price, paid at once', () => {
  const sale = { typeKey: 'download', amount: 500 };
  assert.equal(saleTakesCode(sale), true);
  assert.equal(saleTakesCode({ ...sale, priceMode: 'fixed' }), true);
  assert.equal(saleTakesCode({ ...sale, priceMode: 'pwyw' }), false);
  // A free claim's press is kept as fixed at 0, so no link offers a code.
  assert.equal(
    saleTakesCode({ ...sale, priceMode: 'fixed', amount: 0 }),
    false
  );
  assert.equal(saleTakesCode({ typeKey: 'call', amount: 0 }), false);
  assert.equal(saleTakesCode({ ...sale, typeKey: 'tip' }), false);
  assert.equal(saleTakesCode({ ...sale, typeKey: 'membership' }), false);
});
