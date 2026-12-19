// The database tests' shared D1 (src/test/d1.ts): each copy has every
// migration applied, and copies don't share rows. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { d1Template, migratedD1 } from './d1.ts';

const dirs: string[] = [];
const proxies: { dispose(): Promise<void> }[] = [];

async function open(): Promise<D1Database> {
  const dir = mkdtempSync(join(tmpdir(), 'levuche-d1-copy-'));
  dirs.push(dir);
  migratedD1(dir);
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  proxies.push(proxy);
  return proxy.env.DB;
}

after(async () => {
  for (const proxy of proxies) await proxy.dispose();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

test('a copy has every migration applied, as wrangler would', async () => {
  const db = await open();
  const files = readdirSync(join(import.meta.dirname, '..', '..', 'migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const { results } = await db
    .prepare('SELECT name FROM d1_migrations ORDER BY id')
    .all<{ name: string }>();
  assert.deepEqual(
    results.map((r) => r.name),
    files
  );
});

test('the template is made once and reused', () => {
  assert.equal(d1Template(), d1Template());
});

test('two copies are separate databases', async () => {
  const a = await open();
  const b = await open();
  await a.exec('CREATE TABLE only_here (x INTEGER)');
  await a.prepare('INSERT INTO only_here (x) VALUES (1)').run();
  const seen = await b
    .prepare("SELECT name FROM sqlite_master WHERE name = 'only_here'")
    .all();
  assert.equal(seen.results.length, 0);
});
