// Telling search engines what changed (IndexNow), against a local D1 with
// the app's real migrations and a stand-in for the service. Every name and
// address here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import '../../src/test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../../src/lib/db.ts';
import { domainStore } from '../../src/lib/domain-store.ts';
import { pageStore } from '../../src/lib/page-store.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import {
  INDEXNOW_KEY,
  tellSearchEngines,
  type SearchEnginesEnv,
} from './search-engines.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-told-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SearchEnginesEnv;
const real = globalThis.fetch;
let status = 200;
let sent: { host: string; key: string; urlList: string[] }[] = [];

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = { DB: proxy.env.DB, INDEXNOW: 'on' };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(String(input), 'https://api.indexnow.org/indexnow');
    if (status === 200) sent.push(JSON.parse(String(init?.body)));
    return new Response(null, { status });
  }) as typeof fetch;
});

beforeEach(() => {
  status = 200;
  sent = [];
});

after(async () => {
  globalThis.fetch = real;
  await proxy.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** One run, and each host it told with what it sent. */
async function run() {
  sent = [];
  const result = await tellSearchEngines(env);
  return {
    ...result,
    sent: sent.map(({ host, urlList }) => [host, ...urlList]),
  };
}

test('a page is told of once when it goes live, changes, moves and goes', async () => {
  const workspaceId = 'ws-told';
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create('told-one', starterBlocks('told-one'));
  assert.ok(site);
  // Never live: nothing to tell.
  assert.deepEqual(await run(), { told: 0, stopped: false, sent: [] });

  const pages = pageStore(env.DB, { workspaceId });
  const heading = [{ type: 'section-heading', props: { title: 'Hi' } }];
  await pages.add(site.id, { title: 'Shop', path: 'shop' }, heading);
  const secret = await pages.add(
    site.id,
    { title: 'Secret', path: 'secret' },
    heading
  );
  assert.ok(secret && typeof secret === 'object');
  // New pages are hidden until their creator shows them.
  await env.DB.prepare('UPDATE pages SET hidden = 0 WHERE path = ?1')
    .bind('shop')
    .run();
  await env.DB.prepare('UPDATE pages SET hidden = 1 WHERE id = ?1')
    .bind(secret.id)
    .run();
  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  // Its pages, but not the one kept to its link.
  assert.deepEqual((await run()).sent, [
    [
      'told-one.levuche.page',
      'https://told-one.levuche.page/',
      'https://told-one.levuche.page/shop',
    ],
  ]);
  assert.equal(sent[0].key, INDEXNOW_KEY);
  assert.deepEqual((await run()).sent, []);

  // Two publishes before the next run are one notice.
  assert.equal(await store.publish(site.id, 'user-1', null), 2);
  assert.equal(await store.publish(site.id, 'user-1', null), 3);
  assert.equal((await run()).sent.length, 1);

  // A new address: the old one is fetched again too, and sends them on.
  assert.equal(await store.changeHandle(site.id, 'told-two'), true);
  assert.deepEqual(
    (await run()).sent.map(([host]) => host),
    ['told-one.levuche.page', 'told-two.levuche.page']
  );
  assert.equal(
    await domainStore(env.DB, site.id).connect(
      'www.told.example',
      'a'.repeat(24),
      '2999-01-01T00:00:00.000Z'
    ),
    true
  );
  assert.deepEqual((await run()).sent, []);
  await env.DB.prepare(
    `UPDATE site_domains SET hostname_status = 'active', ssl_status = 'active'
     WHERE site_id = ?1`
  )
    .bind(site.id)
    .run();
  assert.deepEqual(
    (await run()).sent.map(([host]) => host),
    ['told-two.levuche.page', 'www.told.example']
  );

  // Hidden from search, then back, then taken down.
  assert.ok(await store.setHiddenFromSearch(site.id, true));
  assert.deepEqual((await run()).sent, [
    ['www.told.example', 'https://www.told.example/'],
  ]);
  assert.deepEqual((await run()).sent, []);
  assert.ok(await store.setHiddenFromSearch(site.id, false));
  assert.equal((await run()).sent.length, 1);
  await store.setOffline(site.id, true);
  assert.deepEqual((await run()).sent, [
    ['www.told.example', 'https://www.told.example/'],
  ]);
  assert.deepEqual((await run()).sent, []);
});

test('a busy service is asked again next time, a refusal is not', async () => {
  const store = siteStore(env.DB, { workspaceId: 'ws-told-busy' });
  const site = await store.create('told-busy', starterBlocks('told-busy'));
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  for (const busy of [429, 503]) {
    status = busy;
    assert.deepEqual(await run(), { told: 0, stopped: true, sent: [] });
  }
  status = 422;
  assert.equal((await run()).told, 1);
  status = 200;
  assert.deepEqual((await run()).sent, []);
});

test('nothing is sent where it is off, as on dev', async () => {
  const store = siteStore(env.DB, { workspaceId: 'ws-told-dev' });
  const site = await store.create('told-dev', starterBlocks('told-dev'));
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  assert.deepEqual(await tellSearchEngines({ DB: env.DB }), {
    told: 0,
    stopped: false,
  });
  assert.deepEqual(sent, []);
});
