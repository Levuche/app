// What an owner may choose for their affiliate program, and the fans in it
// (app#1022). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  draftOfProgram,
  draftProblems,
  type EditableProgram,
  earnedOf,
  FAN_MOVES,
  fansFrom,
  holdChoices,
  LIMITS,
  moneyWords,
  NEW_PROGRAM,
  percentBpsOf,
  programInput,
  refusedFields,
  shareOf,
  totalsOf,
} from './owner-program-form.ts';

const PROGRAM = 'a'.repeat(24);

test('reads a percent as people type it, and nothing else', () => {
  for (const [typed, bps] of [
    ['20', 2000],
    [' 12.5 % ', 1250],
    ['12,25', 1225],
    ['0', 0],
    ['100', 10_000],
    ['', null],
    ['12.345', null],
    ['-5', null],
    ['1e2', null],
    ['twenty', null],
  ] as const)
    assert.equal(percentBpsOf(typed), bps, typed);
});

test('a new program is inside Levuche’s limits as it opens, but for its name', () => {
  assert.deepEqual(draftProblems(NEW_PROGRAM), ['name']);
  const named = { ...NEW_PROGRAM, name: 'Fans' };
  assert.deepEqual(draftProblems(named), []);
  for (const percent of ['1', '50'])
    assert.deepEqual(draftProblems({ ...named, percent }), [], percent);
  for (const percent of ['0', '0.99', '50.01', '60', '', 'x'])
    assert.deepEqual(draftProblems({ ...named, percent }), ['percent']);
  assert.deepEqual(draftProblems({ ...named, holdDays: 7 }), ['holdDays']);
});

test('a save sends only what Levuche allows, and brings an older program inside', () => {
  assert.deepEqual(
    programInput({ ...NEW_PROGRAM, name: ' Fans ', percent: '25' }),
    {
      name: 'Fans',
      description: null,
      kind: 'percent',
      percentBps: 2500,
      holdDays: 30,
      windowDays: 30,
      join: 'open',
      payoutMethods: ['paypal'],
    }
  );
  const older: EditableProgram = {
    name: 'Old',
    description: 'Share my prints',
    kind: 'fixed',
    percentBps: null,
    holdDays: 7,
    windowDays: 365,
    join: 'invite',
  };
  const draft = draftOfProgram(older);
  assert.equal(draft.percent, '', 'a fixed amount asks for a share');
  assert.deepEqual(draftProblems(draft), ['percent', 'holdDays']);
  const sent = programInput({ ...draft, percent: '10', holdDays: 45 }, older);
  assert.equal(sent.windowDays, LIMITS.maxWindowDays);
  assert.equal(sent.join, 'invite');
  assert.equal(sent.description, 'Share my prints');
});

test('the days offered keep a program’s own, never one under the least', () => {
  assert.deepEqual(holdChoices(30), [30, 45, 60, 90, 120]);
  assert.deepEqual(holdChoices(75), [30, 45, 60, 75, 90, 120]);
  assert.deepEqual(holdChoices(7), [30, 45, 60, 90, 120]);
});

test('a refusal is said at its field', () => {
  assert.deepEqual(
    refusedFields([
      { path: 'percentBps' },
      { path: 'percentBps' },
      { path: 'holdDays' },
      { path: 'tiers.0' },
    ]),
    ['percent', 'holdDays']
  );
  assert.deepEqual(refusedFields([]), []);
});

test('the example’s share never rounds up', () => {
  assert.equal(shareOf(2000, 2000), 400);
  assert.equal(shareOf(999, 3333), 332);
});

const fan = (over: Record<string, unknown> = {}) => ({
  programName: 'Fans',
  affiliate: {
    _id: 'f1',
    programId: PROGRAM,
    user: { id: 'u1', name: ' Ana ', email: null },
    status: 'active',
    code: 'ANA1',
    joinedAt: '2026-12-01T00:00:00.000Z',
    totals: [
      { currency: 'USD', pending: 400, approved: 100, paid: 0 },
      { currency: 'eur', pending: 0, approved: 0, paid: 250 },
    ],
    ...over,
  },
});

test('fans who wait come first, then the newest; a row it can’t read is left out', () => {
  const fans = fansFrom([
    fan(),
    fan({ _id: 'f2', joinedAt: '2026-12-03T00:00:00.000Z' }),
    fan({ _id: 'f3', status: 'pending', joinedAt: '2026-11-01T00:00:00.000Z' }),
    fan({ _id: 'f4', status: 'gone' }),
    fan({ _id: 'f5', programId: '../x' }),
    { programName: 'x', affiliate: null },
  ]);
  assert.deepEqual(
    fans.map((one) => one.id),
    ['f3', 'f2', 'f1']
  );
  assert.equal(fans[2].name, 'Ana');
  assert.equal(fans[2].email, '');
});

test('a fan’s row says whether PayPal is added, and never the address', () => {
  // The older shape of Buildbase's answer; the newer one is below.
  const old = (paypalEmail: string | null) => ({
    paypalEmail,
    bank: null,
    problem: null,
    pending: paypalEmail ? null : { paypalEmail: 'waiting@fans.test' },
  });
  const rows = [
    fan({ payoutDestination: old('ana@fans.test') }),
    fan({ payoutDestination: old(null) }),
    fan({ payoutDestination: { set: true, method: 'paypal', problem: false } }),
    fan({ payoutDestination: { set: false, method: null, problem: false } }),
    fan({ payoutDestination: undefined }),
  ];
  const fans = fansFrom(rows);
  assert.deepEqual(
    fans.map((one) => one.payPal),
    [true, false, true, false, false]
  );
  assert.doesNotMatch(JSON.stringify(fans), /@/);
});

test('what fans earned adds up by currency', () => {
  const [ana] = fansFrom([fan()]);
  assert.equal(moneyWords(ana.totals, earnedOf), '$5 + €2.50');
  const totals = totalsOf(fansFrom([fan(), fan({ _id: 'f2' })]));
  assert.deepEqual(totals, [
    { currency: 'eur', held: 0, ready: 0, paid: 500 },
    { currency: 'usd', held: 800, ready: 200, paid: 0 },
  ]);
  assert.equal(
    moneyWords(totals, (one) => one.held),
    '$8'
  );
  assert.equal(moneyWords([], earnedOf), '');
});

test('someone removed can’t be moved again', () => {
  assert.deepEqual(FAN_MOVES.banned, []);
  assert.equal(FAN_MOVES.pending[0], 'approve');
});
