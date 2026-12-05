// The account holder for selling (#187): kept on the team as an admin
// while the page can sell, and recorded once when someone agrees. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import {
  holderChangeRefused,
  isProtectedHolder,
  recordHolder,
} from './holder.ts';

const ON = { SELLING: 'on' };
const SELLS = { sellingAllowed: true, sellingHolder: 'u1' };

test('the holder is kept only while the page can sell', () => {
  assert.equal(isProtectedHolder(SELLS, ON, 'u1'), true);
  assert.equal(isProtectedHolder(SELLS, ON, 'u2'), false);
  assert.equal(isProtectedHolder(SELLS, {}, 'u1'), false);
  assert.equal(
    isProtectedHolder({ ...SELLS, sellingAllowed: false }, ON, 'u1'),
    false
  );
  assert.equal(
    isProtectedHolder({ ...SELLS, sellingHolder: null }, ON, 'u1'),
    false
  );
});

test('removing the holder, or any role but admin, is refused', () => {
  assert.equal(holderChangeRefused(SELLS, ON, 'u1', { remove: true }), true);
  assert.equal(holderChangeRefused(SELLS, ON, 'u1', { role: 'editor' }), true);
  assert.equal(holderChangeRefused(SELLS, ON, 'u1', { role: 'viewer' }), true);
  assert.equal(holderChangeRefused(SELLS, ON, 'u1', { role: 'admin' }), false);
  assert.equal(holderChangeRefused(SELLS, ON, 'u2', { remove: true }), false);
});

const dir = mkdtempSync(join(tmpdir(), 'levuche-holder-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      dir,
    ],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

test('agreeing records the holder once, and again only after they left', async () => {
  const workspaceId = 'a'.repeat(24);
  assert.ok(await siteStore(db, { workspaceId }).create('holderpage'));
  const site = await siteStore(db, { workspaceId }).current();
  assert.ok(site);
  const team = new Set(['u1', 'u2']);
  const holder = async () =>
    (await siteStore(db, { workspaceId }).current())?.sellingHolder;

  assert.equal(await recordHolder(db, site.id, 'u1', team), 'u1');
  assert.equal(await holder(), 'u1');
  // Another admin agreeing doesn't move it while u1 is on the team.
  assert.equal(await recordHolder(db, site.id, 'u2', team), 'u1');
  assert.equal(await holder(), 'u1');
  // Once u1 has left, the next to agree becomes it.
  assert.equal(await recordHolder(db, site.id, 'u2', new Set(['u2'])), 'u2');
  assert.equal(await holder(), 'u2');
  assert.equal(await recordHolder(db, 'no-such-site', 'u2', team), null);
});
