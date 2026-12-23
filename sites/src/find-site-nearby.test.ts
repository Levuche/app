// Page views read a nearby D1 copy, and only a live site or a permanent
// showcase is taken from it (scale check, Dec 2026). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { findSiteNearby } from './serve.ts';

type Row = Record<string, unknown> | null;

const LIVE: Row = {
  kind: 'site',
  siteId: 'site-1',
  freeAt: null,
  current: 'maya',
  status: 'live',
  liveVersion: 3,
  publishedAt: '2026-12-01T00:00:00.000Z',
  hideFromSearch: 0,
  showBadge: 1,
  domain: null,
  example: 0,
};

/** A stand-in D1 whose copy and primary each answer one row. */
function fakeDb(copy: Row | Error, primary: Row, session = true) {
  const asked = { copy: 0, primary: 0 };
  const reader = (row: Row | Error, which: 'copy' | 'primary') => ({
    prepare: () => ({
      bind: () => ({
        first: async () => {
          asked[which] += 1;
          if (row instanceof Error) throw row;
          return row;
        },
      }),
    }),
  });
  const db = {
    ...reader(primary, 'primary'),
    ...(session ? { withSession: () => reader(copy, 'copy') } : {}),
  } as unknown as D1Database;
  return { db, asked };
}

test('a live site comes from the nearby copy alone', async () => {
  const { db, asked } = fakeDb(LIVE, LIVE);
  const state = await findSiteNearby(db, 'maya');
  assert.equal(state.kind, 'site');
  assert.deepEqual(asked, { copy: 1, primary: 0 });
});

test('a copy that has not caught up is asked again of the primary', async () => {
  // The copy hasn't seen the handle yet; the primary has the live site.
  const { db, asked } = fakeDb(null, LIVE);
  const state = await findSiteNearby(db, 'maya');
  assert.equal(state.kind, 'site');
  assert.deepEqual(asked, { copy: 1, primary: 1 });
});

test('a paused site on the copy is checked on the primary', async () => {
  const { db, asked } = fakeDb({ ...LIVE, status: 'paused' }, LIVE);
  const state = await findSiteNearby(db, 'maya');
  assert.equal(state.kind === 'site' && state.status, 'live');
  assert.deepEqual(asked, { copy: 1, primary: 1 });
});

test('a permanent showcase comes from the nearby copy alone, any other draft does not', async () => {
  const example = {
    ...LIVE,
    status: 'unpublished',
    liveVersion: null,
    example: 1,
  };
  const shown = fakeDb(example, example);
  const state = await findSiteNearby(shown.db, 'maya');
  assert.equal(state.kind === 'site' && state.example, true);
  assert.deepEqual(shown.asked, { copy: 1, primary: 0 });
  // Taken down or paused, or a draft that was never a showcase: asked again.
  for (const row of [
    { ...example, status: 'deleted' },
    { ...example, status: 'paused' },
    { ...example, example: 0 },
  ]) {
    const { db, asked } = fakeDb(row, row);
    await findSiteNearby(db, 'maya');
    assert.deepEqual(asked, { copy: 1, primary: 1 });
  }
});

test('a copy that fails falls back to the primary', async () => {
  const { db, asked } = fakeDb(new Error('copy out of reach'), LIVE);
  const state = await findSiteNearby(db, 'maya');
  assert.equal(state.kind, 'site');
  assert.deepEqual(asked, { copy: 1, primary: 1 });
});

test('without sessions it reads the primary', async () => {
  const { db, asked } = fakeDb(LIVE, LIVE, false);
  await findSiteNearby(db, 'maya');
  assert.deepEqual(asked, { copy: 0, primary: 1 });
});
