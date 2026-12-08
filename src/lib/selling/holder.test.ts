// The account holder for selling (#187): recorded once when the owner
// agrees. Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import { recordHolder } from './holder.ts';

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
