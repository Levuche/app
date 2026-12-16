// The link-card refresh (#5) against a local D1 with the real migrations,
// an in-memory bucket and a stand-in for the linked site: which cards are
// due, that only what still came from the page changes, that pictures are
// matched by their bytes, and that a save made meanwhile wins. Run with
// `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import type { FileBucket } from './files.ts';

// After load-ui, so @levuche/ui loads through its hooks.
const { siteStore } = await import('./db.ts');
const { changedMeanwhile, PART, saver } = await import('./draft-saves.ts');
const { fileUrl, keepPicture } = await import('./files.ts');
const {
  dueLinkCards,
  QUIET_HOURS,
  REFRESH_DAYS,
  refreshCard,
  refreshText,
  runLinkCardRefresh,
} = await import('./link-card-refresh.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-link-refresh-'));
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

const APP = 'https://app.test-levuche.org';
const PAGE = 'https://shop.example.org/chai';
const DAY = 86_400_000;

const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];

/** A small JPEG of the given size. */
function jpeg(width: number, height: number) {
  const segment = (marker: number, body: number[]) => [
    0xff,
    marker,
    ...be16(body.length + 2),
    ...body,
  ];
  return new Uint8Array([
    0xff,
    0xd8,
    ...segment(0xe0, [...text('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...segment(0xc0, [8, ...be16(height), ...be16(width), 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 0x3f, 0]),
    0x12,
    0x34,
    0xff,
    0xd9,
  ]);
}

/** An R2 bucket in memory that can be read back. */
function memoryBucket() {
  const objects = new Map<string, Uint8Array>();
  const bucket: FileBucket = {
    async put(key, value) {
      objects.set(key, value);
    },
    async get(key) {
      const bytes = objects.get(key);
      return bytes
        ? {
            body: new Response(new Uint8Array(bytes)).body as ReadableStream,
            size: bytes.length,
          }
        : null;
    },
    async delete(keys) {
      for (const key of [keys].flat()) objects.delete(key);
    },
  };
  return { bucket, objects };
}

/** The linked site as it is now: its page and its pictures. */
function linkedSite() {
  const site = {
    title: 'Masala chai kit',
    detail: 'Everything for a pot of chai.',
    image: 'https://pics.example.org/kit-1.jpg',
    pictures: new Map<string, Uint8Array>([
      ['https://pics.example.org/kit-1.jpg', jpeg(40, 30)],
      ['https://pics.example.org/kit-2.jpg', jpeg(60, 30)],
    ]),
    down: false,
    asked: [] as string[],
  };
  const fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    site.asked.push(url);
    if (site.down) return new Response('no', { status: 503 });
    const picture = site.pictures.get(url);
    if (picture)
      return new Response(new Uint8Array(picture), {
        headers: { 'content-type': 'image/jpeg' },
      });
    if (url === PAGE)
      return new Response(
        `<html><head><title>${site.title}</title>
         <meta property="og:title" content="${site.title}">
         <meta property="og:description" content="${site.detail}">
         <meta property="og:image" content="${site.image}">
         <meta property="og:image:alt" content="A tin of chai">
         </head><body></body></html>`,
        { headers: { 'content-type': 'text/html; charset=utf-8' } }
      );
    return new Response('not here', { status: 404 });
  }) as typeof globalThis.fetch;
  return { site, fetch };
}

/** A site with one link card, saved long enough ago to be due. */
async function cardOn(handle: string, props: Record<string, unknown>) {
  const store = siteStore(db, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    { type: 'creator-header', props: { name: 'Cards' } },
  ]);
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const block = await store.addBlock(home.id, 'link-card', props);
  assert.ok(block);
  await settled(block.id);
  return { store, site, block };
}

/** Moves a section's last save back a day, past the quiet hours. */
async function settled(blockId: string) {
  await db
    .prepare(
      `UPDATE blocks SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')
       WHERE id = ?1`
    )
    .bind(blockId)
    .run();
}

async function propsOf(blockId: string) {
  const row = await db
    .prepare('SELECT props FROM blocks WHERE id = ?1')
    .bind(blockId)
    .first<{ props: string }>();
  return JSON.parse(row?.props ?? '{}') as Record<string, unknown>;
}

/** A due card for this block only, as the night would read it. */
async function due(blockId: string, now: number) {
  const card = (await dueLinkCards(db, { now, limit: 1000 })).find(
    (one) => one.blockId === blockId
  );
  return card ?? null;
}

test('a title or line changes only while it still holds what the page gave', () => {
  // First read: the page's own words count as the page's.
  assert.deepEqual(refreshText('Chai', undefined, 'Chai'), {
    value: 'Chai',
    state: { page: 'Chai', card: 'Chai' },
  });
  // The creator's own words, on a first read: left, and not followed.
  assert.deepEqual(refreshText('My chai', undefined, 'Chai'), {
    value: 'My chai',
    state: { page: 'Chai' },
  });
  // Still the page's: takes the page's new words.
  assert.deepEqual(
    refreshText('Chai', { page: 'Chai', card: 'Chai' }, 'Chai kit'),
    { value: 'Chai kit', state: { page: 'Chai kit', card: 'Chai kit' } }
  );
  // Changed by the creator since: theirs.
  assert.deepEqual(
    refreshText('Mine', { page: 'Chai', card: 'Chai' }, 'Chai kit'),
    { value: 'Mine', state: { page: 'Chai kit' } }
  );
  // Cleared by the creator: stays empty.
  assert.equal(
    refreshText('', { page: 'Chai', card: 'Chai' }, 'Chai kit').value,
    ''
  );
  // The page says nothing now: the card keeps what it has.
  assert.deepEqual(
    refreshText('Chai', { page: 'Chai', card: 'Chai' }, undefined),
    { value: 'Chai', state: { page: 'Chai', card: 'Chai' } }
  );
});

test('a card is due once a week, not while just saved, and not on a deleted or paused site', async () => {
  const now = Date.now();
  const { site, block } = await cardOn('refresh-due', { href: PAGE });
  assert.ok(await due(block.id, now));

  // Saved within the quiet hours: tomorrow.
  await db
    .prepare('UPDATE blocks SET updated_at = ?2 WHERE id = ?1')
    .bind(block.id, new Date(now - (QUIET_HOURS * 3_600_000) / 2).toISOString())
    .run();
  assert.equal(await due(block.id, now), null);
  await settled(block.id);

  // Read today: due again after REFRESH_DAYS.
  const { fetch } = linkedSite();
  const context = { db, bucket: memoryBucket().bucket, appUrl: APP, fetch };
  const card = await due(block.id, now);
  assert.ok(card);
  await refreshCard(context, card, now);
  assert.equal(await due(block.id, now + DAY), null);
  assert.ok(await due(block.id, now + (REFRESH_DAYS + 1) * DAY));

  for (const status of ['paused', 'deleted']) {
    await db
      .prepare('UPDATE sites SET status = ?2 WHERE id = ?1')
      .bind(site.id, status)
      .run();
    assert.equal(await due(block.id, now + 30 * DAY), null);
  }
});

test('the draft takes the page’s new title and line, and a refused save names the refresh', async () => {
  const { site: linked, fetch } = linkedSite();
  const { site, block } = await cardOn('refresh-words', {
    href: PAGE,
    title: linked.title,
    detail: linked.detail,
  });
  const context = { db, bucket: memoryBucket().bucket, appUrl: APP, fetch };
  let now = Date.now();
  const first = await due(block.id, now);
  assert.ok(first);
  assert.equal(await refreshCard(context, first, now), 'same');

  linked.title = 'Masala chai kit, now with cups';
  linked.detail = 'Everything for a pot of chai, and two cups.';
  now += (REFRESH_DAYS + 1) * DAY;
  const second = await due(block.id, now);
  assert.ok(second);
  assert.equal(await refreshCard(context, second, now), 'updated');
  const props = await propsOf(block.id);
  assert.equal(props.title, 'Masala chai kit, now with cups');
  assert.equal(props.detail, 'Everything for a pot of chai, and two cups.');
  assert.equal(props.href, PAGE);

  // Only the draft: nothing is published.
  const versions = await db
    .prepare('SELECT count(*) AS n FROM versions WHERE site_id = ?1')
    .bind(site.id)
    .first<{ n: number }>();
  assert.equal(versions?.n, 0);

  const save = await db
    .prepare(
      `SELECT what, user_id AS userId, via, saved_at AS savedAt
       FROM draft_saves WHERE site_id = ?1 AND what = ?2`
    )
    .bind(site.id, PART.block(block.id).what)
    .first<{ what: string; userId: string; via: 'refresh'; savedAt: string }>();
  assert.ok(save);
  assert.equal(save.via, 'refresh');
  assert.equal(
    saver(save, () => 'nobody'),
    'Levuche’s link-card refresh'
  );
  assert.match(
    changedMeanwhile(PART.block(block.id), save, () => 'nobody'),
    /^Levuche’s link-card refresh changed this section /
  );
});

test('words the creator typed stay, while the rest follows the page', async () => {
  const { site: linked, fetch } = linkedSite();
  const { store, block } = await cardOn('refresh-mine', {
    href: PAGE,
    title: linked.title,
    detail: linked.detail,
  });
  const context = { db, bucket: memoryBucket().bucket, appUrl: APP, fetch };
  let now = Date.now();
  const first = await due(block.id, now);
  assert.ok(first);
  await refreshCard(context, first, now);

  // The creator gives the card their own title.
  assert.ok(
    await store.updateBlock(block.id, {
      ...(await propsOf(block.id)),
      title: 'My favourite chai',
    })
  );
  await settled(block.id);
  linked.title = 'Chai kit (new)';
  linked.detail = 'Now in a bigger tin.';
  now += (REFRESH_DAYS + 1) * DAY;
  const second = await due(block.id, now);
  assert.ok(second);
  assert.equal(await refreshCard(context, second, now), 'updated');
  const props = await propsOf(block.id);
  assert.equal(props.title, 'My favourite chai');
  assert.equal(props.detail, 'Now in a bigger tin.');
});

test('a picture from the page is matched by its bytes and replaced when the page’s changes; the creator’s own is kept', async () => {
  const { site: linked, fetch } = linkedSite();
  const { bucket } = memoryBucket();
  const store = siteStore(db, { workspaceId: 'ws-refresh-pictures' });
  const site = await store.create('refresh-pictures', [
    { type: 'creator-header', props: { name: 'Pictures' } },
  ]);
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const keep = async (bytes: Uint8Array) => {
    const kept = await keepPicture(db, bucket, {
      siteId: site.id,
      by: 'u1',
      bytes,
    });
    assert.ok('file' in kept);
    return fileUrl(APP, kept.file.id);
  };
  // One card holds the page's picture, as the editor kept it; the other
  // a picture the creator uploaded.
  const fromPage = await keep(linked.pictures.get(linked.image) as Uint8Array);
  const theirs = await keep(jpeg(20, 20));
  const a = await store.addBlock(home.id, 'link-card', {
    href: PAGE,
    title: linked.title,
    image: fromPage,
    imageAlt: 'A tin of chai',
  });
  const b = await store.addBlock(home.id, 'link-card', {
    href: PAGE,
    title: linked.title,
    image: theirs,
    imageAlt: 'My own photo',
  });
  assert.ok(a && b);
  await settled(a.id);
  await settled(b.id);

  const context = { db, bucket, appUrl: APP, fetch };
  let now = Date.now();
  for (const block of [a, b]) {
    const card = await due(block.id, now);
    assert.ok(card);
    assert.equal(await refreshCard(context, card, now), 'same');
  }

  linked.image = 'https://pics.example.org/kit-2.jpg';
  now += (REFRESH_DAYS + 1) * DAY;
  const cardA = await due(a.id, now);
  const cardB = await due(b.id, now);
  assert.ok(cardA && cardB);
  assert.equal(await refreshCard(context, cardA, now), 'updated');
  assert.equal(await refreshCard(context, cardB, now), 'same');

  const propsA = await propsOf(a.id);
  assert.notEqual(propsA.image, fromPage);
  assert.match(
    String(propsA.image),
    /^https:\/\/app\.test-levuche\.org\/files\/[0-9a-f-]{36}$/
  );
  assert.equal(propsA.imageAlt, 'A tin of chai');
  const kept = await db
    .prepare('SELECT uploaded_by AS by, width FROM files WHERE id = ?1')
    .bind(String(propsA.image).split('/').pop())
    .first<{ by: string; width: number }>();
  assert.deepEqual(kept, { by: 'levuche', width: 60 });

  const propsB = await propsOf(b.id);
  assert.equal(propsB.image, theirs);
  assert.equal(propsB.imageAlt, 'My own photo');
});

test('a save made meanwhile wins, and a page that can’t be read waits its week', async () => {
  const { site: linked, fetch } = linkedSite();
  const { store, block } = await cardOn('refresh-meanwhile', {
    href: PAGE,
    title: linked.title,
  });
  const context = { db, bucket: memoryBucket().bucket, appUrl: APP, fetch };
  let now = Date.now();
  const first = await due(block.id, now);
  assert.ok(first);
  await refreshCard(context, first, now);

  linked.title = 'Chai kit, renamed';
  now += (REFRESH_DAYS + 1) * DAY;
  const card = await due(block.id, now);
  assert.ok(card);
  // The creator saves while the page is being read.
  assert.ok(
    await store.updateBlock(block.id, { href: PAGE, title: linked.title + '!' })
  );
  assert.equal(await refreshCard(context, card, now), 'saved-meanwhile');
  assert.equal((await propsOf(block.id)).title, 'Chai kit, renamed!');

  await settled(block.id);
  linked.down = true;
  const counts = await runLinkCardRefresh(context, { now, limit: 1000 });
  assert.ok(counts.unread >= 1);
  const row = await db
    .prepare('SELECT misses FROM link_card_reads WHERE block_id = ?1')
    .bind(block.id)
    .first<{ misses: number }>();
  assert.equal(row?.misses, 1);
  assert.equal(await due(block.id, now + DAY), null);
});

test('a card with no link, or one the server may not read, is noted and left', async () => {
  const { fetch, site: linked } = linkedSite();
  const { block } = await cardOn('refresh-no-link', {
    href: 'http://localhost/admin',
    title: 'Local',
  });
  const context = { db, bucket: memoryBucket().bucket, appUrl: APP, fetch };
  const now = Date.now();
  const card = await due(block.id, now);
  assert.ok(card);
  assert.equal(await refreshCard(context, card, now), 'no-link');
  assert.equal(linked.asked.length, 0);
  assert.equal((await propsOf(block.id)).title, 'Local');
  assert.equal(await due(block.id, now + DAY), null);
});
