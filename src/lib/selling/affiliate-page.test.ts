// What a page's own affiliate program shows anyone (app#1018), from
// Buildbase's public answer. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { programPageOpen, publicProgramFrom } from './affiliate-page.ts';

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
  payoutMethods: ['transfer', 'crypto'],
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
    paidBy: ['transfer'],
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
