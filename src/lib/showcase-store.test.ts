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
  claimOf,
  claimsPaying,
  endShowcase,
  finishClaim,
  makeShowcase,
  openClaim,
  recentClaims,
  removeShowcase,
  shareShowcase,
  showcaseByToken,
  heldByOther,
  renewHold,
  showcaseList,
  showcases,
  startClaim,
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

test('“Remove this page” ends it at once, and the account can’t have one again', async () => {
  const { site } = await page('ws-rm', 'rmme');
  const sam = { platform: 'instagram', handle: 'sam.removes' } as const;
  await makeShowcase(db, { siteId: site.id, account: sam, by: 'staff1' });
  const link = await shareShowcase(db, site.id, 'staff1');
  assert.ok(link);
  assert.equal(await removeShowcase(db, link.token), true);
  assert.equal(await showcaseByToken(db, link.token), null);
  assert.equal(await removeShowcase(db, link.token), false);
  assert.equal(await shareShowcase(db, site.id, 'staff1'), null);
  assert.ok(!(await showcases(db)).some((one) => one.handle === 'rmme'));
  const again = await page('ws-rm2', 'rmme2');
  assert.equal(
    await makeShowcase(db, {
      siteId: again.site.id,
      account: sam,
      by: 'staff1',
    }),
    'removed-before'
  );
});

test('a paid claim moves the page into the claimer’s workspace; a second one loses', async () => {
  const { site } = await page('ws-team', 'claimme');
  await makeShowcase(db, { siteId: site.id, account: maya, by: 'staff1' });
  const link = await shareShowcase(db, site.id, 'staff1');
  assert.ok(link);
  const start = new Date();
  const first = await startClaim(
    db,
    {
      siteId: site.id,
      userId: 'creator1',
      workspaceId: 'ws-creator1',
      fromWorkspaceId: 'ws-team',
    },
    start
  );
  assert.ok(first);
  const asSecond = {
    siteId: site.id,
    userId: 'creator2',
    workspaceId: 'ws-creator2',
    fromWorkspaceId: 'ws-team',
  };
  // One claimer at a time: the first holds it for CLAIM_HOLD_MINUTES.
  const in10 = new Date(start.getTime() + 10 * 60_000);
  assert.equal(await startClaim(db, asSecond, in10), null);
  assert.ok(await heldByOther(db, site.id, 'creator2', in10));
  assert.equal(await heldByOther(db, site.id, 'creator1', in10), null);
  assert.equal(await renewHold(db, first, in10), true);
  // Renewed at 10 minutes, so still held at 35; open again after 40.
  const in35 = new Date(start.getTime() + 35 * 60_000);
  assert.equal(await startClaim(db, asSecond, in35), null);
  const in41 = new Date(start.getTime() + 41 * 60_000);
  assert.equal(await heldByOther(db, site.id, 'creator2', in41), null);
  const second = await startClaim(db, asSecond, in41);
  assert.ok(second);
  // Now the second holds it, and the first can't renew until it ends.
  assert.equal(await renewHold(db, first, in41), false);
  assert.deepEqual(await openClaim(db, site.id, 'creator1'), first);
  assert.deepEqual(await claimsPaying(db, 'creator1'), [first]);
  assert.equal(await claimOf(db, first.id, 'creator2'), null);

  assert.equal(await finishClaim(db, first), 'claimed');
  // Again changes nothing.
  assert.equal(
    await finishClaim(db, (await claimOf(db, first.id, 'creator1'))!),
    'claimed'
  );
  const theirs = await siteStore(db, { workspaceId: 'ws-creator1' }).current();
  assert.equal(theirs?.id, site.id);
  assert.equal(theirs?.showcaseFor, null);
  assert.equal(theirs?.status, 'unpublished');
  assert.equal(
    await siteStore(db, { workspaceId: 'ws-team' }).current(),
    undefined
  );
  assert.equal(await showcaseByToken(db, link.token), null);
  // Its blocks came with it, and it publishes as any page.
  assert.ok(
    (await siteStore(db, { workspaceId: 'ws-creator1' }).draft(site.id))
      ?.pages[0].blocks.length
  );
  assert.equal(
    await siteStore(db, { workspaceId: 'ws-creator1' }).publish(
      site.id,
      'creator1',
      null
    ),
    1
  );

  assert.equal(await finishClaim(db, second), 'lost');
  assert.deepEqual(await claimsPaying(db, 'creator2'), []);
  const rows = await recentClaims(db);
  assert.equal(rows.find((one) => one.id === second.id)?.status, 'lost');
  assert.equal(rows.find((one) => one.id === first.id)?.handle, 'claimme');

  // The team's table keeps it, claimed, with who it was made for and the
  // lost claim to refund; and the removed one, marked so.
  const list = await showcaseList(db);
  const claimed = list.find((one) => one.handle === 'claimme');
  assert.deepEqual(claimed?.account, maya);
  assert.equal(claimed?.by, 'staff1');
  assert.equal(claimed?.claim?.userId, 'creator1');
  assert.equal(claimed?.lost, 1);
  assert.ok(list.find((one) => one.handle === 'rmme')?.removedAt);
});
