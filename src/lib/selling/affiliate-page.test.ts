// What a page's own affiliate program shows anyone (app#1018), from
// Buildbase's public answer. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fanRowFrom,
  invitedTo,
  joinRefusalFrom,
  programPageOpen,
  publicProgramFrom,
  readPublicProgram,
} from './affiliate-page.ts';

const ID = 'a'.repeat(24);
const row = (over: Record<string, unknown> = {}) => ({
  _id: ID,
  owner: { type: 'seller', sellerId: 's1' },
  name: ' Fans ',
  description: '',
  kind: 'percent',
  percentBps: 1250,
  holdDays: 30,
  join: 'approval',
  payoutMethods: ['transfer', 'paypal', 'wise_export', 'crypto'],
  active: true,
  tiers: [],
  ...over,
});

test('an open program reads as what it pays, when and to whom', () => {
  const read = {
    id: ID,
    name: 'Fans',
    description: null,
    pays: '12.5% of each sale',
    rises: false,
    holdDays: 30,
    approval: true,
    paidBy: ['transfer', 'paypal', 'wise_export'],
  };
  assert.deepEqual(publicProgramFrom(row(), ID), read);
  assert.deepEqual(publicProgramFrom({ success: true, data: row() }, ID), read);
  const fixed = publicProgramFrom(
    row({
      kind: 'fixed',
      percentBps: null,
      fixedAmount: 250,
      currency: 'usd',
      join: 'open',
      tiers: [{ threshold: 10, fixedAmount: 500 }],
    }),
    ID
  );
  assert.equal(fixed?.pays, '$2.50 for each one sold');
  assert.equal(fixed?.rises, true);
  assert.equal(fixed?.approval, false);
});

test('anything not open to everyone, or not readable, is no program', () => {
  for (const over of [
    { active: false },
    { join: 'invite' },
    { join: undefined },
    { owner: { type: 'app' } },
    { _id: 'b'.repeat(24) },
    { percentBps: 0 },
    { percentBps: null },
    { kind: 'fixed', fixedAmount: 100, currency: 'dollars' },
    { kind: 'other' },
    { holdDays: null },
  ])
    assert.equal(publicProgramFrom(row(over), ID), null, JSON.stringify(over));
  for (const answer of [null, 'no', [], { success: true, data: null }])
    assert.equal(publicProgramFrom(answer, ID), null);
});

test('programs show only once fans can agree to the terms and join', () => {
  const on = { SELLING: 'on', OWNER_AFFILIATES: 'on' };
  const versions = (effectiveAt: string) =>
    JSON.stringify([{ version: '1.0', effectiveAt, textHash: 'a'.repeat(64) }]);
  const now = new Date('2027-01-01T00:00:00.000Z');
  const started = versions('2026-06-01T00:00:00.000Z');
  const later = versions('2028-06-01T00:00:00.000Z');
  assert.equal(programPageOpen(on, now), null, 'no terms published');
  assert.equal(
    programPageOpen({ ...on, FAN_TERMS_VERSIONS: started }, now),
    'terms'
  );
  assert.equal(
    programPageOpen({ ...on, FAN_TERMS_VERSIONS: later }, now),
    null
  );
  assert.equal(programPageOpen({ ...on, FAN_TERMS_VERSIONS: '{' }, now), null);
  for (const off of [{ SELLING: 'on' }, { OWNER_AFFILIATES: 'on' }])
    assert.equal(
      programPageOpen({ ...off, FAN_TERMS_VERSIONS: started }, now),
      null
    );
  // Skipping agreements counts only on a dev deploy: production names no
  // Buildbase environment.
  const skip = { ...on, SELLING_SKIP_AGREEMENTS: 'on' };
  assert.equal(programPageOpen(skip, now), null);
  assert.equal(
    programPageOpen({ ...skip, BUILDBASE_ENVIRONMENT: ' ' }, now),
    null
  );
  assert.equal(
    programPageOpen({ ...skip, BUILDBASE_ENVIRONMENT: 'dev' }, now),
    'skipped'
  );
});

test('a fan sees only their own row in this program', () => {
  const mine = (over: Record<string, unknown> = {}) => ({
    programId: ID,
    code: 'MAYA_1',
    status: 'active',
    totals: [{ currency: 'usd', pending: 100, approved: 50, paid: 0 }],
    ...over,
  });
  assert.deepEqual(
    fanRowFrom({ docs: [mine({ programId: 'b'.repeat(24) }), mine()] }, ID),
    {
      code: 'MAYA_1',
      status: 'active',
      totals: [{ currency: 'usd', held: 100, ready: 50, paid: 0 }],
    }
  );
  assert.deepEqual(
    fanRowFrom({ docs: [mine({ totals: [{ currency: 'usd' }] })] }, ID)?.totals,
    [],
    'money it can’t read is left out'
  );
  for (const answer of [
    null,
    { docs: [] },
    { docs: [mine({ programId: 'b'.repeat(24) })] },
    { docs: [mine({ status: 'odd' })] },
    { docs: [mine({ code: '"><script>' })] },
  ])
    assert.equal(fanRowFrom(answer, ID), null);
});

test('a refused join says why in our own words', () => {
  const why = (code: string, path = 'affiliate') =>
    joinRefusalFrom({ status: 422, problems: [{ path, code }] });
  assert.equal(why('affiliate_is_seller'), 'own');
  assert.equal(why('invalid_code', 'code'), 'code');
  assert.equal(why('code_taken', 'code'), 'taken');
  assert.equal(joinRefusalFrom({ status: 404 }), 'closed');
  assert.equal(joinRefusalFrom(new Error('timeout')), 'failed');
  assert.equal(joinRefusalFrom(undefined), 'failed');
});

test('an invitation counts only for its program, and only unanswered', () => {
  const one = { programId: ID, status: 'pending' };
  assert.equal(invitedTo({ docs: [one] }, ID), true);
  assert.equal(
    invitedTo({ docs: [{ ...one, status: 'declined' }] }, ID),
    false
  );
  assert.equal(invitedTo({ docs: [one] }, 'b'.repeat(24)), false);
  assert.equal(invitedTo(null, ID), false);
});

test('the public read: gone is null, and no answer throws', async (t) => {
  const key = { server: 'https://api.example', orgId: 'org-dev' };
  let status = 200;
  const asked: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    asked.push(url);
    return new Response(JSON.stringify(row()), { status });
  });
  assert.equal((await readPublicProgram(key, ID, {}))?.id, ID);
  assert.deepEqual(asked, [
    `https://api.example/api/v1/guest/org-dev/affiliate-programs/${ID}`,
  ]);
  status = 404;
  assert.equal(await readPublicProgram(key, ID, {}), null);
  status = 503;
  await assert.rejects(readPublicProgram(key, ID, {}), /503/);
});
