// Showcase pages against a local D1 with the real migrations (#565):
// making one, share links that end, publishing and the preview link
// refused, and turning it back. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { keepCode } from './affiliate-codes.ts';
import { previewByCode, siteStore } from './db.ts';
import {
  claimOf,
  claimsPaying,
  currentShowcaseLink,
  endShowcase,
  finishClaim,
  makeShowcase,
  openClaim,
  recentClaims,
  removeShowcase,
  shareShowcase,
  turnOffShowcaseLinks,
  showcaseByToken,
  heldByOther,
  renewHold,
  showcaseLeftOut,
  showcaseList,
  showcases,
  startClaim,
  setShowcasePermanent,
  claimableShowcase,
  showcaseCandidates,
} from './showcase-store.ts';
import { pageStore } from './page-store.ts';
import { homeDraft } from './home-start.ts';
import { copyableShowcase, copyShowcase } from './showcase-copy.ts';
import { keepPicture, type FileBucket } from './files.ts';
import {
  FOREVER,
  hashShareToken,
  newShareToken,
  showcaseLinkPath,
} from './showcase.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-showcase-'));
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

const maya = { platform: 'instagram', handle: 'maya' } as const;
/** Someone not signed in pressing Remove. */
const visitor = { userId: null, team: false };

async function page(workspaceId: string, handle: string) {
  const store = siteStore(db, { workspaceId });
  const site = await store.create(handle);
  assert.ok(site);
  const home = (await store.pages(site.id)).find((one) => one.isHome)!;
  assert.ok(await store.addBlock(home.id, 'text-block', { text: 'Hi' }));
  assert.ok(await store.addBlock(home.id, 'form-section', {}));
  return { store, site };
}

test('a showcase opens only at its share link, which doesn’t end', async () => {
  const { store, site } = await page('ws-show', 'maya');
  const before = await store.makePreviewLink(site.id, { days: 1, by: 'u' });
  assert.ok(before);
  const now = new Date();
  assert.equal(
    await makeShowcase(db, {
      siteId: site.id,
      account: maya,
      by: 'staff1',
      now,
    }),
    'made'
  );
  // Its preview link ended, and no new one can be made.
  assert.equal(await store.previewLink(site.id), null);
  assert.deepEqual(await previewByCode(db, 'maya', before.code), {
    kind: 'ended',
  });
  assert.equal(
    await store.makePreviewLink(site.id, { days: 1, by: 'u' }),
    null
  );
  assert.equal(await store.openPreview(site.id, 'u'), null);

  const first = await shareShowcase(db, site.id, 'staff1', now);
  assert.ok(first);
  assert.equal(first.endsAt, FOREVER);
  const found = await showcaseByToken(db, first.token, now);
  assert.equal(found?.handle, 'maya');
  assert.deepEqual(found?.account, maya);
  assert.ok(found?.draft.pages[0].blocks.some((b) => b.type === 'text-block'));

  // Years later, the showcase and its link still work (owner, 10 Dec 2026).
  const years = new Date(now.getTime() + 5 * 365 * 24 * 3600_000);
  assert.ok(await showcaseByToken(db, first.token, years));
  assert.deepEqual(await currentShowcaseLink(db, site.id, years), {
    token: first.token,
    endsAt: FOREVER,
    permanent: false,
    handle: 'maya',
  });
  // A new link is a short code, with the page's name beside it, so the
  // link reads /showcase/maya/<code> (owner, 18 Dec 2026).
  assert.match(first.token, /^[2-9a-hjkmnp-z]{12}$/);
  assert.equal(first.handle, 'maya');

  // A new link turns the older one off: one working link at a time.
  const later = new Date(now.getTime() + 1000);
  const second = await shareShowcase(db, site.id, 'staff1', later);
  assert.ok(second && second.token !== first.token);
  assert.equal(await showcaseByToken(db, first.token, later), null);
  assert.ok(await showcaseByToken(db, second.token, later));
  assert.equal(
    (await currentShowcaseLink(db, site.id, later))?.token,
    second.token
  );

  // Unknown and malformed tokens open nothing.
  assert.equal(await showcaseByToken(db, 'a'.repeat(64), now), null);
  assert.equal(await showcaseByToken(db, 'k7p2qx9m4tab', now), null);
  assert.equal(await showcaseByToken(db, 'maya', now), null);
  assert.equal(await showcaseByToken(db, '../etc', now), null);

  const [row] = (await showcases(db, later)).filter(
    (one) => one.handle === 'maya'
  );
  assert.equal(row.openLinks, 1);
  const [listed] = (await showcaseList(db, later)).filter(
    (one) => one.handle === 'maya'
  );
  assert.deepEqual(listed.link, { token: second.token, endsAt: FOREVER });
  assert.equal(listed.madeAt, now.toISOString());
  assert.equal(row.by, 'staff1');
  assert.deepEqual(
    [...(await showcaseLeftOut(db, [listed.siteId]))],
    [[site.id, ['Form']]]
  );

  // Turn off links: the page stays a showcase, opening at no link.
  assert.equal(await turnOffShowcaseLinks(db, site.id), 1);
  assert.equal(await showcaseByToken(db, second.token, later), null);
  assert.equal(await currentShowcaseLink(db, site.id, later), null);
  assert.equal(await turnOffShowcaseLinks(db, site.id), 0);
  const again = await shareShowcase(db, site.id, 'staff1', later);
  assert.ok(again && (await showcaseByToken(db, again.token, later)));
  // Never on a page that isn't a showcase.
  assert.equal(await turnOffShowcaseLinks(db, 'no-such-site'), 0);
});

test('a link made before named links still opens its showcase (18 Dec 2026)', async () => {
  const { site } = await page('ws-show-old', 'old-link');
  assert.equal(
    await makeShowcase(db, { siteId: site.id, account: maya, by: 'staff1' }),
    'made'
  );
  // A link as they were made before: a 64-letter token, kept beside its
  // hash, as the 27 sent on 18 Dec 2026 were.
  const token = newShareToken();
  await db
    .prepare(
      `INSERT INTO showcase_links (token_hash, site_id, made_by, ends_at, token)
       VALUES (?1, ?2, 'staff1', ?3, ?4)`
    )
    .bind(await hashShareToken(token), site.id, FOREVER, token)
    .run();
  const found = await showcaseByToken(db, token);
  assert.equal(found?.handle, 'old-link');
  // Copying the working link again keeps it, now with the page's name, so
  // /showcase/old-link/<token> opens the same page as /showcase/<token>.
  assert.deepEqual(await currentShowcaseLink(db, site.id), {
    token,
    endsAt: FOREVER,
    permanent: false,
    handle: 'old-link',
  });
  assert.equal(
    showcaseLinkPath(token, found?.handle),
    `/showcase/old-link/${token}`
  );
  // Only a new link turns it off.
  const fresh = await shareShowcase(db, site.id, 'staff1');
  assert.ok(fresh && fresh.token.length === 12);
  assert.equal(await showcaseByToken(db, token), null);
  assert.ok(await showcaseByToken(db, fresh.token));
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

test('a showcase doesn’t end, and turning it back ends every link', async () => {
  const { store, site } = await page('ws-show3', 'kim');
  const made = new Date('2026-01-01T00:00:00Z');
  await makeShowcase(db, {
    siteId: site.id,
    account: maya,
    by: 'staff1',
    now: made,
  });
  // Long past the 30 days showcases used to have, it still shares.
  const link = await shareShowcase(
    db,
    site.id,
    'staff1',
    new Date('2026-03-01T00:00:00Z')
  );
  assert.ok(link);
  assert.ok(
    await showcaseByToken(db, link.token, new Date('2027-03-01T00:00:00Z'))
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
  assert.ok(await removeShowcase(db, link.token, visitor));
  assert.equal(await showcaseByToken(db, link.token), null);
  assert.equal(await removeShowcase(db, link.token, visitor), null);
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
  // The team had an email tool on it, with a sign-up on its way.
  const tool = crypto.randomUUID();
  await db.batch([
    db
      .prepare(
        `INSERT INTO email_tools (id, site_id, tool, key_sealed, key_end,
           key_at, made_by, made_at)
         VALUES (?1, ?2, 'kit', ?3, 'made', '2026', 'staff1', '2026')`
      )
      .bind(tool, site.id, 'x'.repeat(40)),
    db
      .prepare(
        `INSERT INTO email_tool_sends (id, connection_id, site_id, answer_id,
           made_at, next_at) VALUES (?1, ?2, ?3, 'a1', '2026', '2026')`
      )
      .bind(crypto.randomUUID(), tool, site.id),
  ]);
  const kept = async () =>
    (
      await db
        .prepare(
          `SELECT (SELECT COUNT(*) FROM email_tools WHERE site_id = ?1)
             + (SELECT COUNT(*) FROM email_tool_sends WHERE site_id = ?1) AS n`
        )
        .bind(site.id)
        .first<{ n: number }>()
    )?.n;
  assert.equal(await kept(), 2);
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

  // The claimer is an affiliate: their page's badge takes their code.
  await keepCode(db, 'creator1', 'CREATOR1');
  assert.equal(await finishClaim(db, first), 'claimed');
  // The team's key never comes along.
  assert.equal(await kept(), 0);
  assert.equal(
    (
      await db
        .prepare('SELECT badge_ref AS ref FROM sites WHERE id = ?1')
        .bind(site.id)
        .first<{ ref: string | null }>()
    )?.ref,
    'CREATOR1'
  );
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

test('a permanent showcase’s link is public, nobody claims or removes it, and turning it off stops its links', async () => {
  const { site } = await page('ws-keep', 'keepme');
  const made = new Date('2026-01-01T00:00:00Z');
  await makeShowcase(db, {
    siteId: site.id,
    account: maya,
    by: 'staff1',
    now: made,
  });
  const old = await shareShowcase(db, site.id, 'staff1', made);
  assert.ok(old && !old.permanent);
  // Ordinary showcases aren't copied.
  assert.equal(await copyableShowcase(db, old.token, made), null);

  const on = new Date('2026-01-01T12:00:00Z');
  assert.equal(await setShowcasePermanent(db, site.id, true, on), 'permanent');
  assert.equal(
    await setShowcasePermanent(db, site.id, true, on),
    'not-changed'
  );
  // The link made before still works, years later.
  const years = new Date('2031-06-01T00:00:00Z');
  const found = await showcaseByToken(db, old.token, years);
  assert.equal(found?.permanent, true);
  assert.equal(found?.linkEndsAt, FOREVER);
  assert.equal(
    (await currentShowcaseLink(db, site.id, years))?.permanent,
    true
  );
  assert.ok(await copyableShowcase(db, old.token, years));

  // Not claimable or removable from a link.
  assert.equal(await claimableShowcase(db, old.token, years), null);
  assert.equal(
    await startClaim(
      db,
      {
        siteId: site.id,
        userId: 'u9',
        workspaceId: 'w9',
        fromWorkspaceId: 'ws-keep',
      },
      years
    ),
    null
  );
  assert.equal(await removeShowcase(db, old.token, visitor, years), null);
  assert.ok(await showcaseByToken(db, old.token, years));
  const [row] = (await showcaseList(db, years)).filter(
    (one) => one.handle === 'keepme'
  );
  assert.equal(row.permanent, true);

  // A new link replaces the public one.
  const link = await shareShowcase(db, site.id, 'staff1', years);
  assert.equal(link?.permanent, true);
  assert.equal(link?.endsAt, FOREVER);
  assert.equal(await showcaseByToken(db, old.token, years), null);
  assert.ok(link && (await showcaseByToken(db, link.token, years)));

  // Off again: its links, which may be on a public page, stop at once, but
  // the showcase doesn't end, and can be shared privately and claimed.
  assert.equal(
    await setShowcasePermanent(db, site.id, false, years),
    'not-permanent'
  );
  assert.equal(await showcaseByToken(db, link!.token, years), null);
  assert.equal(
    await setShowcasePermanent(db, site.id, false, years),
    'not-changed'
  );
  const later = new Date('2033-01-01T00:00:00Z');
  const fresh = await shareShowcase(db, site.id, 'staff1', later);
  assert.ok(fresh && !fresh.permanent);
  assert.equal(
    (await claimableShowcase(db, fresh.token, later))?.permanent,
    false
  );
  // Calling Off on a showcase that isn't permanent leaves its link alone.
  assert.ok(await showcaseByToken(db, fresh.token, later));
});

/** An R2 bucket in memory. */
function memoryBucket() {
  const objects = new Map<string, Uint8Array>();
  const bucket: FileBucket = {
    async put(key, value) {
      objects.set(key, value);
    },
    async get(key) {
      const value = objects.get(key);
      return value
        ? {
            body: new Blob([new Uint8Array(value)]).stream(),
            size: value.length,
          }
        : null;
    },
    async delete(keys) {
      for (const key of [keys].flat()) objects.delete(key);
    },
  };
  return bucket;
}

/** A small PNG. */
function png() {
  const be32 = (n: number) => [
    n >>> 24,
    (n >> 16) & 0xff,
    (n >> 8) & 0xff,
    n & 0xff,
  ];
  const text = (t: string) => [...t].map((c) => c.charCodeAt(0));
  const chunk = (type: string, body: number[]) => [
    ...be32(body.length),
    ...text(type),
    ...body,
    0,
    0,
    0,
    0,
  ];
  return new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk('IHDR', [...be32(20), ...be32(10), 8, 6, 0, 0, 0]),
    ...chunk('IDAT', []),
    ...chunk('IEND', []),
  ]);
}

test('a page made like a permanent showcase is an exact copy, with its own pictures', async () => {
  const bucket = memoryBucket();
  const { store, site } = await page('ws-copyfrom', 'copyfrom');
  const kept = await keepPicture(db, bucket, {
    siteId: site.id,
    by: 'staff1',
    bytes: png(),
  });
  assert.ok('file' in kept);
  const home = (await store.pages(site.id)).find((one) => one.isHome)!;
  const pic = await store.addBlock(home.id, 'image-block', {
    src: `/files/${kept.file.id}`,
    alt: 'Hi',
  });
  assert.ok(pic);
  // The example's own "Make yours" band, which a copy never carries (#1107).
  await store.addBlock(home.id, 'featured-link', {
    title: 'Make yours for $9',
    href: 'https://app.levuche.com/new?showcase=copyfrom&quick=1',
  });
  await store.setTheme(site.id, { look: 'bold' });
  await store.saveLayout(home.id, 'desktop', [
    { i: pic.id, x: 0, y: 0, w: 2, h: 2 },
  ]);
  await makeShowcase(db, { siteId: site.id, account: maya, by: 'staff1' });
  await setShowcasePermanent(db, site.id, true);
  const link = await shareShowcase(db, site.id, 'staff1');
  assert.ok(link);
  const source = await copyableShowcase(db, link.token);
  assert.ok(source);
  // By its address too, once permanent.
  assert.equal((await copyableShowcase(db, 'copyfrom'))?.siteId, site.id);
  assert.equal(await copyableShowcase(db, 'maya'), null);

  const mine = siteStore(db, { workspaceId: 'ws-copy' });
  const copy = await mine.create('mycopy');
  assert.ok(copy);
  await copyShowcase(db, bucket, mine, { source, siteId: copy.id, by: 'u1' });
  const copyHome = (await mine.pages(copy.id)).find((one) => one.isHome)!;
  const blocks = await mine.blocks(copyHome.id);
  // The form stays out, as on the share link, and so does the "Make yours"
  // band; the rest comes across in order.
  assert.deepEqual(
    blocks.map((b) => b.type),
    ['text-block', 'image-block']
  );
  const src = String(blocks[1].props.src);
  assert.notEqual(src, `/files/${kept.file.id}`);
  const newId = src.replace('/files/', '');
  const row = await db
    .prepare('SELECT site_id AS siteId FROM files WHERE id = ?1')
    .bind(newId)
    .first<{ siteId: string }>();
  assert.equal(row?.siteId, copy.id);
  assert.equal((await mine.current())?.showcaseFor ?? null, null);
  const layouts = await mine.layouts(copyHome.id);
  assert.deepEqual(
    (layouts.desktop as { i: string }[]).map((one) => one.i),
    [blocks[1].id]
  );
});

test('a page made on the home page is filled in as they made it', async () => {
  const mine = siteStore(db, { workspaceId: 'ws-homepage' });
  const site = await mine.create('homepage-made');
  assert.ok(site);
  const made = homeDraft(
    {
      blocks: [
        { type: 'faq-list', props: { items: [] } },
        { type: 'form-section', props: {} },
        { type: 'tip-jar', props: { title: 'Leave a tip' } },
      ],
      places: [
        { x: 0, y: 0, w: 4, h: 5 },
        { x: 4, y: 0, w: 6, h: 5 },
        { x: 0, y: 5, w: 10, h: 5 },
      ],
    },
    { look: 'paper' },
    (_, props) => props
  );
  await copyShowcase(db, memoryBucket(), mine, {
    source: { siteId: site.id, draft: made },
    made,
    siteId: site.id,
    by: 'u1',
    isSelling: () => true,
  });
  const home = (await mine.pages(site.id)).find((one) => one.isHome)!;
  const blocks = await mine.blocks(home.id);
  // Nothing is left out, as it is of an example's share link.
  assert.deepEqual(
    blocks.map((one) => one.type),
    ['faq-list', 'form-section', 'tip-jar']
  );
  const layouts = await mine.layouts(home.id);
  assert.deepEqual(
    (layouts.desktop as { i: string; w: number }[]).map(({ i, w }) => [i, w]),
    blocks.map((one, at) => [one.id, [4, 6, 10][at]])
  );
});

test('a copy has its own of a picture the example shows from another site of the same uploader', async () => {
  const bucket = memoryBucket();
  const { store, site } = await page('ws-sharedfrom', 'sharedfrom');
  const { site: other } = await page('ws-othersite', 'othersite');
  const { site: strangers } = await page('ws-strangers', 'strangers');
  const upload = async (siteId: string, by: string) => {
    const kept = await keepPicture(db, bucket, { siteId, by, bytes: png() });
    assert.ok('file' in kept);
    return kept.file.id;
  };
  const own = await upload(site.id, 'staff1');
  const shared = await upload(other.id, 'staff1');
  const theirs = await upload(strangers.id, 'someone');
  const home = (await store.pages(site.id)).find((one) => one.isHome)!;
  for (const id of [own, shared, theirs])
    await store.addBlock(home.id, 'image-block', {
      src: `/files/${id}`,
      alt: 'A loaf',
    });
  await makeShowcase(db, { siteId: site.id, account: maya, by: 'staff1' });
  await setShowcasePermanent(db, site.id, true);
  const source = await copyableShowcase(db, 'sharedfrom');
  assert.ok(source);

  const mine = siteStore(db, { workspaceId: 'ws-sharedcopy' });
  const copy = await mine.create('sharedcopy');
  assert.ok(copy);
  await copyShowcase(db, bucket, mine, { source, siteId: copy.id, by: 'u1' });
  const { results } = await db
    .prepare('SELECT id FROM files WHERE site_id = ?1')
    .bind(copy.id)
    .all<{ id: string }>();
  const kept = new Set(results.map((file) => `/files/${file.id}`));
  const copyHome = (await mine.pages(copy.id)).find((one) => one.isHome)!;
  // Publish refuses a page that shows a file it doesn't keep, so the first
  // two are the copy's own; someone else's file is never taken.
  assert.deepEqual(
    (await mine.blocks(copyHome.id))
      .filter((block) => block.type === 'image-block')
      .map((block) => kept.has(String(block.props.src))),
    [true, true, false]
  );
});

test('a copy brings the example’s other pages only where a site may have several (#6)', async () => {
  const bucket = memoryBucket();
  const { store, site } = await page('ws-pagesfrom', 'pagesfrom');
  const kept = await keepPicture(db, bucket, {
    siteId: site.id,
    by: 'staff1',
    bytes: png(),
  });
  assert.ok('file' in kept);
  const theirs = pageStore(db, { workspaceId: 'ws-pagesfrom' });
  const shop = await theirs.add(site.id, { title: 'Shop', path: 'shop' }, [
    { type: 'section-heading', props: { title: 'Shop' } },
    { type: 'form-section', props: {} },
    { type: 'image-block', props: { src: `/files/${kept.file.id}`, alt: 'A' } },
  ]);
  assert.ok(shop && typeof shop === 'object');
  const picture = (await store.blocks(shop.id))[2];
  await store.setFrame(shop.id, 'column', 'beside');
  await store.saveLayout(shop.id, 'desktop', [
    { i: picture.id, x: 1, y: 0, w: 2, h: 2 },
  ]);
  const settings = { title: 'Shop', path: 'shop' };
  assert.equal(
    await theirs.save(
      shop.id,
      { ...settings, hidden: false },
      { ...settings, hidden: true }
    ),
    true
  );
  await theirs.add(site.id, { title: 'Prices', path: 'prices' }, []);
  await makeShowcase(db, { siteId: site.id, account: maya, by: 'staff1' });
  await setShowcasePermanent(db, site.id, true);
  const source = await copyableShowcase(db, 'pagesfrom');
  assert.ok(source);

  // One page to a site: its home page alone, as before.
  const one = siteStore(db, { workspaceId: 'ws-onecopy' });
  const first = await one.create('onecopy');
  assert.ok(first);
  await copyShowcase(db, bucket, one, {
    source,
    siteId: first.id,
    by: 'u1',
  });
  assert.equal((await one.pages(first.id)).length, 1);

  const mine = siteStore(db, { workspaceId: 'ws-pagescopy' });
  const copy = await mine.create('pagescopy');
  assert.ok(copy);
  await copyShowcase(db, bucket, mine, {
    source,
    siteId: copy.id,
    by: 'u1',
    pages: pageStore(db, { workspaceId: 'ws-pagescopy' }),
  });
  const pages = await mine.pages(copy.id);
  assert.deepEqual(
    pages.map((each) => [each.title, each.path, each.hidden]),
    [
      [pages[0].title, '', false],
      ['Shop', 'shop', false],
      ['Prices', 'prices', true],
    ]
  );
  assert.equal(pages[1].frame, 'column');
  // Without the form, with its own picture, where the example has it.
  const blocks = await mine.blocks(pages[1].id);
  assert.deepEqual(
    blocks.map((block) => block.type),
    ['section-heading', 'image-block']
  );
  assert.notEqual(blocks[1].props.src, `/files/${kept.file.id}`);
  assert.deepEqual((await mine.layouts(pages[1].id)).desktop, [
    { i: blocks[1].id, x: 1, y: 0, w: 2, h: 2 },
  ]);
});

test('a copy’s pictures are copied a few at a time, and one that is gone is left out', async () => {
  const bucket = memoryBucket();
  const { store, site } = await page('ws-manyfrom', 'manyfrom');
  const home = (await store.pages(site.id)).find((one) => one.isHome)!;
  const ids: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const kept = await keepPicture(db, bucket, {
      siteId: site.id,
      by: 'staff1',
      bytes: png(),
    });
    assert.ok('file' in kept);
    ids.push(kept.file.id);
    await store.addBlock(home.id, 'image-block', {
      src: `/files/${kept.file.id}`,
      alt: `Picture ${i}`,
    });
  }
  await makeShowcase(db, { siteId: site.id, account: maya, by: 'staff1' });
  await setShowcasePermanent(db, site.id, true);
  const source = await copyableShowcase(db, 'manyfrom');
  assert.ok(source);

  // A bucket that is slow to read, and counts how many reads are open. One
  // picture is gone from it.
  let open = 0;
  let most = 0;
  const slow: FileBucket = {
    ...bucket,
    async get(key) {
      open += 1;
      most = Math.max(most, open);
      await new Promise((done) => setTimeout(done, 5));
      open -= 1;
      return key.includes(ids[3]) ? null : bucket.get(key);
    },
  };
  const mine = siteStore(db, { workspaceId: 'ws-manycopy' });
  const copy = await mine.create('manycopy');
  assert.ok(copy);
  await copyShowcase(db, slow, mine, { source, siteId: copy.id, by: 'u1' });
  assert.equal(most, 4);

  // Each section still has its own picture, in its own place.
  const copyHome = (await mine.pages(copy.id)).find((one) => one.isHome)!;
  const blocks = (await mine.blocks(copyHome.id)).filter(
    (block) => block.type === 'image-block'
  );
  assert.deepEqual(
    blocks.map((block) => block.props.alt),
    ids.map((_, i) => `Picture ${i}`)
  );
  const { results } = await db
    .prepare('SELECT id FROM files WHERE site_id = ?1')
    .bind(copy.id)
    .all<{ id: string }>();
  const own = new Set(results.map((file) => `/files/${file.id}`));
  assert.equal(own.size, 6);
  blocks.forEach((block, i) =>
    assert.equal(own.has(String(block.props.src)), i !== 3, `picture ${i}`)
  );
  assert.equal(new Set(blocks.map((block) => block.props.src)).size, 7);
});

test('the team sees its own pages that could be showcases', async () => {
  const { store, site } = await page('ws-cand', 'candidate1');
  const listed = async () =>
    (await showcaseCandidates(db, ['ws-cand'])).map((one) => one.handle);
  assert.deepEqual(await listed(), ['candidate1']);
  // Another workspace's pages aren't listed.
  assert.deepEqual(await showcaseCandidates(db, ['ws-nobody']), []);
  await makeShowcase(db, { siteId: site.id, account: maya, by: 'staff1' });
  assert.deepEqual(await listed(), []);
  await endShowcase(db, site.id);
  assert.deepEqual(await listed(), ['candidate1']);
  await store.publish(site.id, 'u1', null);
  assert.deepEqual(await listed(), []);
});

test('a showcase someone holds at the checkout is never made permanent (app#739)', async () => {
  const { site } = await page('ws-hold', 'holdme');
  const start = new Date();
  await makeShowcase(db, {
    siteId: site.id,
    account: maya,
    by: 'staff1',
    now: start,
  });
  const claim = await startClaim(
    db,
    {
      siteId: site.id,
      userId: 'creator9',
      workspaceId: 'ws-creator9',
      fromWorkspaceId: 'ws-hold',
    },
    start
  );
  assert.ok(claim);
  const in5 = new Date(start.getTime() + 5 * 60_000);
  assert.equal(
    await setShowcasePermanent(db, site.id, true, in5),
    'claim-paying'
  );
  assert.equal(
    (
      await claimableShowcase(
        db,
        (await shareShowcase(db, site.id, 'staff1', in5))!.token,
        in5
      )
    )?.permanent,
    false
  );
  // Once the hold has run out, the team may keep it.
  const later = new Date(start.getTime() + 2 * 60 * 60_000);
  assert.equal(
    await setShowcasePermanent(db, site.id, true, later),
    'permanent'
  );
  // A claimed page isn't a showcase any more, so it can't be made permanent.
  const other = await page('ws-claimed', 'claimedone');
  await makeShowcase(db, {
    siteId: other.site.id,
    account: { platform: 'instagram', handle: 'claimed.one' },
    by: 'staff1',
  });
  const paid = await startClaim(db, {
    siteId: other.site.id,
    userId: 'creator8',
    workspaceId: 'ws-creator8',
    fromWorkspaceId: 'ws-claimed',
  });
  assert.ok(paid);
  assert.equal(await finishClaim(db, paid), 'claimed');
  assert.equal(
    await setShowcasePermanent(db, other.site.id, true),
    'not-changed'
  );
});

test('the sections a share link leaves out are read only for the showcases asked for (#1508)', async () => {
  const asked: string[] = [];
  const watched = {
    prepare: (sql: string) => {
      asked.push(sql);
      return db.prepare(sql);
    },
    batch: (statements: Parameters<D1Database['batch']>[0]) =>
      db.batch(statements),
  } as D1Database;
  const all = await showcaseList(watched);
  // The list itself reads no section of any page.
  assert.ok(!asked.some((sql) => sql.includes('blocks')));
  assert.equal((await showcaseLeftOut(watched, [])).size, 0);
  assert.ok(!asked.some((sql) => sql.includes('b.type')));
  assert.ok(all.length > 1);
  const some = await showcaseLeftOut(watched, [all[0].siteId]);
  assert.ok([...some.keys()].every((id) => id === all[0].siteId));
  const sections = asked.filter((sql) => sql.includes('b.type'));
  assert.equal(sections.length, 1);
  for (const sql of sections) {
    const { results } = await db
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .bind(JSON.stringify([all[0].siteId]))
      .all<{ detail: string }>();
    const plan = results.map((row) => row.detail).join('\n');
    assert.match(plan, /SEARCH b USING/);
    assert.doesNotMatch(plan, /SCAN b/);
  }
});
