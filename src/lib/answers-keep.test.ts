// Deleting form answers by age (#663) on a real (local) D1: off unless
// chosen, only what's old enough, only that page's. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../test/load-ui.ts';
import { migratedD1 } from '../test/d1.ts';
import {
  answersKept,
  answersOlder,
  clearOldAnswers,
  KEEP_CHOICES,
  keepAnswers,
  keepFrom,
} from './answers-keep.ts';

const { siteStore } = await import('./db.ts');

const NOW = new Date('2026-12-24T03:00:00.000Z');
const dir = mkdtempSync(join(tmpdir(), 'levuche-answers-keep-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
let mine = '';
let other = '';

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  const make = async (workspace: string, handle: string) =>
    (await siteStore(db, { workspaceId: workspace.repeat(24) }).create(handle))!
      .id;
  mine = await make('a', 'asha');
  other = await make('b', 'ben');
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** Answers sent this many days before NOW, less a minute when `just`. */
async function sent(siteId: string, id: string, days: number, just = 0) {
  const at = new Date(NOW.getTime() - days * 86_400_000 + just * 60_000);
  await db
    .prepare(
      `INSERT INTO form_answers (id, site_id, page_path, block_id, version, answers, created_at)
       VALUES (?1, ?2, '', 'b', 1, '[]', ?3)`
    )
    .bind(id, siteId, at.toISOString())
    .run();
}
const left = async (siteId: string) =>
  (
    await db
      .prepare('SELECT id FROM form_answers WHERE site_id = ?1 ORDER BY id')
      .bind(siteId)
      .all<{ id: string }>()
  ).results.map((row) => row.id);

beforeEach(async () => {
  await db.prepare('DELETE FROM form_answers').run();
  await keepAnswers(db, mine, null);
  await keepAnswers(db, other, null);
});

test('a form sends a length offered or never, nothing else', () => {
  assert.equal(keepFrom('never'), null);
  assert.equal(keepFrom('90'), 90);
  for (const bad of ['', '0', '1', '91', '-30', '90 ', null, undefined, 90])
    assert.equal(keepFrom(bad), undefined, String(bad));
});

test('the database takes every length offered and no other', async () => {
  for (const days of KEEP_CHOICES) {
    await keepAnswers(db, mine, days);
    assert.equal(await answersKept(db, mine), days);
  }
  await assert.rejects(keepAnswers(db, mine, 1 as never));
  assert.equal(await answersKept(db, other), null);
});

test('with nothing chosen, answers of any age stay', async () => {
  await sent(mine, 'old', 3000);
  assert.deepEqual(await clearOldAnswers(db, NOW), { deleted: 0 });
  assert.deepEqual(await left(mine), ['old']);
});

test('only answers past the length go, and only on that page', async () => {
  await sent(mine, 'a-past', 91);
  await sent(mine, 'b-just-inside', 90, 1);
  await sent(mine, 'c-new', 0);
  await sent(other, 'd-other', 400);
  assert.equal(await answersOlder(db, mine, 90, NOW), 1);
  assert.equal(await answersOlder(db, mine, 30, NOW), 2);
  await keepAnswers(db, mine, 90);
  // Saving deletes nothing by itself: the night does.
  assert.equal((await left(mine)).length, 3);
  assert.deepEqual(await clearOldAnswers(db, NOW), { deleted: 1 });
  assert.deepEqual(await left(mine), ['b-just-inside', 'c-new']);
  assert.deepEqual(await left(other), ['d-other']);
  // Back to never: nothing more goes.
  await keepAnswers(db, mine, null);
  const later = new Date(NOW.getTime() + 900 * 86_400_000);
  assert.deepEqual(await clearOldAnswers(db, later), { deleted: 0 });
});

test('a busy night stops, and the next one goes on', async () => {
  await keepAnswers(db, mine, 30);
  for (let n = 0; n < 5; n += 1) await sent(mine, `old-${n}`, 40 + n);
  const small = { atOnce: 2, rounds: 2 };
  assert.deepEqual(await clearOldAnswers(db, NOW, small), { deleted: 4 });
  assert.deepEqual(await clearOldAnswers(db, NOW, small), { deleted: 1 });
  assert.deepEqual(await left(mine), []);
});
