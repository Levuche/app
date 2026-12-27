// What was cancelled, against a local D1 with the real migrations. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import {
  askCancel,
  cancellationsOf,
  closeCancellation,
  openCancellations,
  settleRefunded,
} from './cancel-store.ts';
import { siteStore } from './db.ts';
import { starterBlocks } from './starter.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-cancel-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const purchase = (grantId: string, feature = 'site') => ({
  grantId,
  offerSlug: `${feature}-offer`,
  feature,
  paidAt: '2026-12-20T09:00:00.000Z',
});
const who = (n: string) => ({
  siteId: `site-${n}`,
  workspaceId: `ws-${n}`,
  userId: `user-${n}`,
});

test('pressing twice asks once, and keeps the first day', async () => {
  const at = new Date('2026-12-27T10:00:00.000Z');
  const first = await askCancel(db, who('twice'), purchase('g1'), at);
  assert.equal(first.fresh, true);
  assert.equal(first.row.askedAt, at.toISOString());
  const again = await askCancel(
    db,
    { ...who('twice'), userId: 'user-other' },
    purchase('g1'),
    new Date('2026-12-28T10:00:00.000Z')
  );
  assert.equal(again.fresh, false);
  assert.equal(again.row.id, first.row.id);
  assert.equal(again.row.askedAt, at.toISOString());
  assert.equal(again.row.userId, 'user-twice');
});

test('a page sees its own cancellations only', async () => {
  await askCancel(db, who('mine'), purchase('g2'));
  await askCancel(db, who('theirs'), purchase('g2'));
  const mine = await cancellationsOf(db, 'ws-mine');
  assert.deepEqual([...mine.keys()], ['g2']);
  assert.equal(mine.get('g2')?.siteId, 'site-mine');
  assert.equal((await cancellationsOf(db, 'ws-none')).size, 0);
});

test('a refund settles the purchase it names, on its own page only', async () => {
  await askCancel(db, who('paid'), purchase('g3'));
  await askCancel(db, who('paid'), purchase('g4', 'pack-media'));
  await askCancel(db, who('waits'), purchase('g3'));
  await db.batch([settleRefunded(db, 'ws-paid', ['g9', 'g3'])]);
  const rows = await cancellationsOf(db, 'ws-paid');
  assert.equal(rows.get('g3')?.settledAs, 'refunded');
  assert.ok(rows.get('g3')?.settledAt);
  assert.equal(rows.get('g4')?.settledAs, null);
  const other = await cancellationsOf(db, 'ws-waits');
  assert.equal(other.get('g3')?.settledAs, null);
});

test('the team sees what is still to pay back, the oldest first, and can close one', async () => {
  const store = siteStore(db, { workspaceId: 'ws-open' });
  const site = await store.create('cancel-open', starterBlocks('Open'));
  assert.ok(site);
  const ask = { ...who('open'), siteId: site.id };
  const old = new Date('2020-01-02T10:00:00.000Z');
  const older = new Date('2020-01-01T10:00:00.000Z');
  const { row } = await askCancel(db, ask, purchase('g5'), old);
  await askCancel(db, who('open2'), purchase('g5'), older);
  const open = await openCancellations(db);
  assert.deepEqual(
    open.slice(0, 2).map((one) => [one.askedAt, one.handle]),
    [
      [older.toISOString(), null],
      [old.toISOString(), 'cancel-open'],
    ]
  );

  assert.equal(await closeCancellation(db, row.id, 'staff-1'), true);
  assert.equal(await closeCancellation(db, row.id, 'staff-2'), false);
  assert.equal(await closeCancellation(db, 'nope', 'staff-1'), false);
  assert.ok(!(await openCancellations(db)).some((one) => one.id === row.id));
  // Paid back after all: Buildbase's word wins.
  await db.batch([settleRefunded(db, 'ws-open', ['g5'])]);
  const rows = await cancellationsOf(db, 'ws-open');
  assert.equal(rows.get('g5')?.settledAs, 'refunded');
});
