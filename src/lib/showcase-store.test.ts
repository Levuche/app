// Showcase pages against a local D1 with the real migrations (#565):
// making one, share links that end, publishing and the preview link
// refused, and turning it back. Run with `npm test`.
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
  endShowcase,
  makeShowcase,
  shareShowcase,
  showcaseByToken,
  showcases,
} from './showcase-store.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-showcase-'));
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

const maya = { platform: 'instagram', handle: 'maya' } as const;

async function page(workspaceId: string, handle: string) {
  const store = siteStore(db, { workspaceId });
  const site = await store.create(handle);
  assert.ok(site);
  const home = (await store.pages(site.id)).find((one) => one.isHome)!;
  assert.ok(await store.addBlock(home.id, 'text-block', { text: 'Hi' }));
  assert.ok(await store.addBlock(home.id, 'form-section', {}));
  return { store, site };
}

test('a showcase opens only at a share link, for 24 hours', async () => {
  const { store, site } = await page('ws-show', 'maya');
  await store.setPreview(site.id, true);
  assert.equal(
    await makeShowcase(db, { siteId: site.id, account: maya, by: 'staff1' }),
    'made'
  );
  // Its private preview link went off, and can't come back.
  assert.equal(await store.previewToken(site.id), null);
  assert.equal(await store.setPreview(site.id, true), null);

  const now = new Date();
  const first = await shareShowcase(db, site.id, 'staff1', now);
  assert.ok(first);
  const found = await showcaseByToken(db, first.token, now);
  assert.equal(found?.handle, 'maya');
  assert.deepEqual(found?.account, maya);
  assert.ok(found?.draft.pages[0].blocks.some((b) => b.type === 'text-block'));

  // A new Share leaves the first link working; each ends on its own time.
  const later = new Date(now.getTime() + 23 * 3600_000);
  const second = await shareShowcase(db, site.id, 'staff1', later);
  assert.ok(second && second.token !== first.token);
  assert.ok(await showcaseByToken(db, first.token, later));
  const pastFirst = new Date(now.getTime() + 24 * 3600_000 + 1000);
  assert.equal(await showcaseByToken(db, first.token, pastFirst), null);
  assert.ok(await showcaseByToken(db, second.token, pastFirst));

  // Unknown and malformed tokens open nothing.
  assert.equal(await showcaseByToken(db, 'a'.repeat(64), now), null);
  assert.equal(await showcaseByToken(db, '../etc', now), null);

  const [row] = (await showcases(db, later)).filter(
    (one) => one.handle === 'maya'
  );
  assert.equal(row.openLinks, 2);
  assert.equal(row.by, 'staff1');
  assert.deepEqual(row.leftOut, ['Form']);
});

test('a showcase can’t be published, and a published page can’t be one', async () => {
  const { store, site } = await page('ws-show2', 'ana');
  assert.equal(
    await makeShowcase(db, { siteId: site.id, account: maya, by: 'staff1' }),
    'made'
  );
  assert.equal(await store.publish(site.id, 'u1', null), null);
  assert.equal((await store.current())?.showcaseFor, 'instagram:maya');

  const live = await page('ws-live', 'leo');
  assert.equal(await live.store.publish(live.site.id, 'u1', null), 1);
  assert.equal(
    await makeShowcase(db, {
      siteId: live.site.id,
      account: maya,
      by: 'staff1',
    }),
    'published'
  );
  assert.equal(
    await makeShowcase(db, {
      siteId: 'no-such-site',
      account: maya,
      by: 'staff1',
    }),
    'no-page'
  );
});

test('an ended showcase shares nothing, and turning it back ends every link', async () => {
  const { store, site } = await page('ws-show3', 'kim');
  const made = new Date('2026-01-01T00:00:00Z');
  await makeShowcase(db, {
    siteId: site.id,
    account: maya,
    by: 'staff1',
    now: made,
  });
  // 30 days later it has ended: no new links, and old ones stop.
  const link = await shareShowcase(
    db,
    site.id,
    'staff1',
    new Date('2026-01-30T12:00:00Z')
  );
  assert.ok(link);
  assert.equal(
    await showcaseByToken(db, link.token, new Date('2026-01-31T01:00:00Z')),
    null
  );
  assert.equal(
    await shareShowcase(
      db,
      site.id,
      'staff1',
      new Date('2026-02-01T00:00:00Z')
    ),
    null
  );

  const { store: other, site: page2 } = await page('ws-show4', 'joy');
  await makeShowcase(db, { siteId: page2.id, account: maya, by: 'staff1' });
  const open = await shareShowcase(db, page2.id, 'staff1');
  assert.ok(open);
  assert.equal(await endShowcase(db, page2.id), true);
  assert.equal(await showcaseByToken(db, open.token), null);
  assert.equal(await endShowcase(db, page2.id), false);
  // An ordinary page again: it publishes as any page.
  assert.equal(await other.publish(page2.id, 'u1', null), 1);
  assert.ok(store);
});
