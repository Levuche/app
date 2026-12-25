// The stand-in that keeps selling tables and page tables apart in tests
// (./selling-groups.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { SELLING_TABLES } from '../lib/selling/db.ts';
import { migratedD1 } from './d1.ts';
import { groupedD1, groupsOf, mixOf } from './selling-groups.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-groups-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = groupedD1(proxy.env.DB);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

test('a text is told apart by the tables it names', () => {
  assert.deepEqual(
    groupsOf(
      `INSERT INTO tip_messages (order_id) SELECT value FROM json_each(?1)
       ON CONFLICT (order_id) DO UPDATE SET message = excluded.message`
    ),
    { selling: ['tip_messages'], pages: [] }
  );
  assert.deepEqual(groupsOf('UPDATE sites SET status = ?1'), {
    selling: [],
    pages: ['sites'],
  });
  assert.equal(mixOf('SELECT 1 FROM sites', 'DELETE FROM handles'), null);
  assert.equal(
    mixOf('DELETE FROM service_orders', 'DELETE FROM pages'),
    'service_orders with pages'
  );
});

test('a statement over both groups is refused', () => {
  assert.throws(
    () =>
      db.prepare(
        `SELECT o.order_id FROM order_origins o JOIN sites s
         ON s.id = o.site_id`
      ),
    /One statement names .*order_origins with sites/
  );
});

test('a batch over both groups is refused, before anything is written', async () => {
  assert.throws(
    () =>
      db.batch([
        db.prepare('DELETE FROM tip_messages WHERE site_id = ?1').bind('x'),
        db.prepare('DELETE FROM pages WHERE site_id = ?1').bind('x'),
      ]),
    /One batch names .*tip_messages with pages/
  );
});

test('anything else goes through as it is', async () => {
  const [one, two] = await db.batch<{ n: number }>([
    db.prepare('SELECT count(*) AS n FROM sites WHERE id = ?1').bind('x'),
    db.prepare('SELECT count(*) AS n FROM handles'),
  ]);
  assert.equal(one.results[0].n, 0);
  assert.equal(typeof two.results[0].n, 'number');
  assert.deepEqual(
    await db
      .prepare('SELECT ?1 AS yes FROM sites LIMIT 0')
      .bind(1)
      .all()
      .then((answer) => answer.results),
    []
  );
});

test('every selling table of today is on the list', async () => {
  const { results } = await db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all<{ name: string }>();
  const today = results
    .map((one) => one.name)
    .filter((name) =>
      /^(buyer_(consents|email)|selling_events|tip_|service_|order_)/.test(name)
    );
  assert.equal(today.length, 10);
  for (const name of today) assert.ok(SELLING_TABLES.includes(name), name);
});
