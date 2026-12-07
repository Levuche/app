// shortLinkStore against a local D1 with the real migrations applied (#30):
// making, changing and removing links, the limit, names, clicks, and that
// one workspace can't read or change another's links. Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from './db.ts';
import {
  countClick,
  shortLinkFor,
  shortLinkStore,
} from './short-link-store.ts';
import { MAX_SHORT_LINKS, type ShortLinkFields } from './short-links.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-short-links-'));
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

const spring: ShortLinkFields = {
  name: 'spring',
  target: 'https://shop.example.com/sale',
  source: 'instagram',
  medium: 'bio',
  campaign: '',
};

async function newSite(workspaceId: string, handle: string) {
  const site = await siteStore(db, { workspaceId }).create(handle);
  assert.ok(site);
  return { site, store: shortLinkStore(db, { workspaceId }) };
}

test('a short link is made, changed, counted and removed', async () => {
  const { site, store } = await newSite('ws-go-one', 'goone');
  const made = await store.create(site.id, spring, 'user-1');
  assert.ok(made && typeof made === 'object');
  assert.equal(made.name, 'spring');
  assert.equal(made.clicks, 0);
  assert.deepEqual([...(await store.names(site.id))], ['spring']);

  // It answers the link's new saved time (#437).
  assert.equal(
    typeof (await store.update(site.id, made.id, {
      ...spring,
      target: 'https://shop.example.com/summer',
      campaign: 'summer',
    })),
    'string'
  );
  const found = await shortLinkFor(db, site.id, 'spring');
  assert.equal(found?.target, 'https://shop.example.com/summer');
  assert.equal(found?.campaign, 'summer');

  await countClick(db, made.id);
  await countClick(db, made.id);
  assert.equal((await store.list(site.id))[0]?.clicks, 2);

  assert.equal(await store.remove(site.id, made.id), true);
  assert.equal(await shortLinkFor(db, site.id, 'spring'), null);
  assert.equal(await store.remove(site.id, made.id), false);
});

test('two links of one page can’t share a name', async () => {
  const { site, store } = await newSite('ws-go-name', 'goname');
  assert.equal(typeof (await store.create(site.id, spring, 'u')), 'object');
  assert.equal(await store.create(site.id, spring, 'u'), 'taken');
  // Another page can use the same name.
  const other = await newSite('ws-go-name-2', 'goname2');
  assert.equal(
    typeof (await other.store.create(other.site.id, spring, 'u')),
    'object'
  );
});

test(`a page has up to ${MAX_SHORT_LINKS} short links`, async () => {
  const { site, store } = await newSite('ws-go-full', 'gofull');
  for (let i = 0; i < MAX_SHORT_LINKS; i++)
    assert.equal(
      typeof (await store.create(site.id, { ...spring, name: `l${i}` }, 'u')),
      'object'
    );
  assert.equal(
    await store.create(site.id, { ...spring, name: 'one-more' }, 'u'),
    'full'
  );
});

test('another workspace can’t read or change a page’s links', async () => {
  const { site, store } = await newSite('ws-go-own', 'goown');
  const made = await store.create(site.id, spring, 'u');
  assert.ok(made && typeof made === 'object');
  const stranger = shortLinkStore(db, { workspaceId: 'ws-go-stranger' });
  assert.deepEqual(await stranger.list(site.id), []);
  assert.equal(
    await stranger.create(site.id, { ...spring, name: 'x' }, 'u'),
    null
  );
  assert.equal(await stranger.update(site.id, made.id, spring), false);
  assert.equal(await stranger.remove(site.id, made.id), false);
  assert.equal((await store.list(site.id)).length, 1);
});

test('the database keeps names and targets to the rules', async () => {
  const { site } = await newSite('ws-go-rules', 'gorules');
  const insert = (name: string, target: string) =>
    db
      .prepare(
        `INSERT INTO short_links (id, site_id, name, target, created_by)
         VALUES (?1, ?2, ?3, ?4, 'u')`
      )
      .bind(crypto.randomUUID(), site.id, name, target)
      .run();
  await assert.rejects(insert('Spring', 'https://a.example'));
  await assert.rejects(insert('spring sale', 'https://a.example'));
  await assert.rejects(insert('spring', 'http://a.example'));
  await insert('spring', 'https://a.example');
});
