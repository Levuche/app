// Pictures from other sites, copied at publish so a live page loads them
// from here (kept-pictures.ts). Against a local D1 with the real
// migrations, an in-memory bucket and a stand-in for the other sites. Run
// with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../test/d1.ts';

const { siteStore } = await import('./db.ts');
const { fileUrl, sweepFiles } = await import('./files.ts');
const { appUrl } = await import('./site.ts');
const {
  isOutsidePicture,
  keepLivePictures,
  keepOutsidePictures,
  MAX_NEW_COPIES,
  outsidePictures,
  unkeptPictures,
  withKeptPictures,
} = await import('./kept-pictures.ts');

type FileBucket = import('./files.ts').FileBucket;
type SiteSnapshot = import('./db.ts').SiteSnapshot;

const dir = mkdtempSync(join(tmpdir(), 'levuche-kept-'));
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

const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];

/** A small JPEG. */
function jpeg(width = 40, height = 30) {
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

function memoryBucket() {
  const objects = new Map<string, Uint8Array>();
  const bucket: FileBucket = {
    async put(key, value) {
      objects.set(key, value);
    },
    async get() {
      return null;
    },
    async delete(keys) {
      for (const key of [keys].flat()) objects.delete(key);
    },
  };
  return { bucket, objects };
}

/** Other sites: a picture at every address, except those `down` names. */
function otherSites(down: (url: string) => boolean = () => false) {
  const asked: string[] = [];
  const fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    asked.push(url);
    if (down(url)) return new Response('nope', { status: 503 });
    return new Response(jpeg(), { headers: { 'content-type': 'image/jpeg' } });
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}

const PHOTO = 'https://photos.picture-host.net/me.jpg';
const COVER = 'https://cdn.picture-host.net/cover.jpg';
const BACK = 'https://cdn.picture-host.net/back.jpg';
const LINK = 'https://shop.example/item';
const UPLOAD = `${appUrl}/files/0b0c6c62-1f0c-4f8e-9a51-6a3d8c0d1e2f`;

const snapshotOf = (
  blocks: { id: string; type: string; props: Record<string, unknown> }[],
  theme: Record<string, unknown> = {}
) =>
  ({ theme, pages: [{ id: 'p', path: '', blocks }] }) as never as SiteSnapshot;

test('only pictures on other sites are found, in picture settings and the page’s background', () => {
  assert.ok(isOutsidePicture(PHOTO));
  assert.ok(!isOutsidePicture(UPLOAD));
  assert.ok(!isOutsidePicture('data:image/png;base64,AAAA'));
  assert.ok(!isOutsidePicture('/backgrounds/dunes.webp'));
  assert.ok(!isOutsidePicture('http://plain.example/a.jpg'));
  const snapshot = snapshotOf(
    [
      { id: 'a', type: 'creator-header', props: { avatar: PHOTO } },
      {
        id: 'b',
        type: 'link-card',
        // The link's own address is not a picture, even to the same site.
        props: { url: LINK, image: { src: COVER, focus: { x: 0.2 } } },
      },
      { id: 'c', type: 'site-image', props: { src: UPLOAD } },
      { id: 'd', type: 'link-card', props: { url: PHOTO } },
    ],
    {
      background: {
        type: 'layers',
        layers: [{ type: 'image', src: BACK }, { type: 'glow' }],
      },
    }
  );
  assert.deepEqual(outsidePictures(snapshot).sort(), [BACK, COVER, PHOTO]);

  // Going live: each shows its copy, one with no copy is left out, and the
  // link to the same address as a picture stays as it was.
  const live = withKeptPictures(snapshot, {
    [PHOTO]: `${appUrl}/files/copy-photo`,
    [COVER]: `${appUrl}/files/copy-cover`,
  });
  const [a, b, c, d] = live.pages[0].blocks;
  assert.equal(a.props.avatar, `${appUrl}/files/copy-photo`);
  assert.deepEqual(b.props.image, {
    src: `${appUrl}/files/copy-cover`,
    focus: { x: 0.2 },
  });
  assert.equal(b.props.url, LINK);
  assert.equal(c.props.src, UPLOAD);
  assert.equal(d.props.url, PHOTO);
  assert.deepEqual((live.theme.background as { layers: unknown[] }).layers, [
    { type: 'glow' },
  ]);
  assert.deepEqual(outsidePictures(live), []);

  // And back, as the draft held it.
  const back = unkeptPictures(
    live,
    new Map([
      [`${appUrl}/files/copy-photo`, PHOTO],
      [`${appUrl}/files/copy-cover`, COVER],
    ])
  );
  assert.equal(back.pages[0].blocks[0].props.avatar, PHOTO);
  assert.deepEqual(back.pages[0].blocks[1].props.image, {
    src: COVER,
    focus: { x: 0.2 },
  });
});

test('a single background picture with no copy is left out', () => {
  const live = withKeptPictures(
    snapshotOf([], { background: { type: 'image', src: BACK, dim: 40 } }),
    {}
  );
  assert.equal(live.theme.background, undefined);
});

async function siteWith(handle: string, avatar: string) {
  const store = siteStore(db, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    { type: 'creator-header', props: { name: 'Kept', avatar } },
  ]);
  assert.ok(site);
  return { store, site };
}

async function versionSnapshot(siteId: string, number: number) {
  const row = await db
    .prepare('SELECT snapshot FROM versions WHERE site_id = ?1 AND number = ?2')
    .bind(siteId, number)
    .first<{ snapshot: string }>();
  return JSON.parse(row?.snapshot ?? '{}') as SiteSnapshot;
}

test('publishing shows a copy in the version, keeps the draft, and reuses the copy', async () => {
  const { store, site } = await siteWith('kept-one', PHOTO);
  const { bucket, objects } = memoryBucket();
  const sites = otherSites();
  const draft = await store.draft(site.id);
  assert.ok(draft);

  const first = await keepOutsidePictures(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot: draft,
    fetch: sites.fetch,
  });
  assert.equal(first.missed, 0);
  assert.deepEqual(sites.asked, [PHOTO]);
  assert.equal(objects.size, 1);
  const copy = first.kept[PHOTO];
  assert.match(copy ?? '', new RegExp(`^${appUrl}/files/[0-9a-f-]{36}$`));

  const number = await store.publish(
    site.id,
    'creator-1',
    null,
    undefined,
    [],
    {},
    (snapshot) => withKeptPictures(snapshot, first.kept)
  );
  assert.ok(number);
  const live = await versionSnapshot(site.id, number);
  assert.equal(live.pages[0].blocks[0].props.avatar, copy);
  // The draft keeps what the creator gave.
  const after = await store.draft(site.id);
  assert.equal(after?.pages[0].blocks[0].props.avatar, PHOTO);
  // Nothing differs between the draft and the live page: the copy reads
  // as the address it came from.
  const since = await store.sinceLive(site.id);
  assert.deepEqual(since?.changes, []);

  // The next publish asks nothing of the other site.
  const again = await keepOutsidePictures(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot: after!,
    fetch: sites.fetch,
  });
  assert.deepEqual(again.kept, first.kept);
  assert.equal(sites.asked.length, 1);

  // The sweep leaves the copy the live version shows.
  await db
    .prepare(
      `UPDATE files SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours') WHERE site_id = ?1`
    )
    .bind(site.id)
    .run();
  await sweepFiles(db, bucket, site.id);
  assert.equal(objects.size, 1);
  assert.equal(fileUrl(appUrl, [...objects.keys()][0].split('/').pop()!), copy);
});

test('a picture that can’t be fetched is left out of the live page, and counted', async () => {
  const { store, site } = await siteWith('kept-down', PHOTO);
  const { bucket } = memoryBucket();
  const draft = await store.draft(site.id);
  const got = await keepOutsidePictures(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot: draft!,
    fetch: otherSites(() => true).fetch,
  });
  assert.deepEqual(got, { kept: {}, missed: 1 });
  const number = await store.publish(
    site.id,
    'creator-1',
    null,
    undefined,
    [],
    {},
    (snapshot) => withKeptPictures(snapshot, got.kept)
  );
  const live = await versionSnapshot(site.id, number!);
  assert.equal(live.pages[0].blocks[0].props.avatar, '');
  // Not passing copies leaves the version as the draft is (other callers).
  const plain = await store.publish(site.id, 'creator-1', null);
  const asIs = await versionSnapshot(site.id, plain!);
  assert.equal(asIs.pages[0].blocks[0].props.avatar, PHOTO);
});

test('a picture left out at publish is no change to discard, and Discard keeps it in the draft', async () => {
  const { store, site } = await siteWith('kept-discard', PHOTO);
  const draft = await store.draft(site.id);
  const header = draft!.pages[0].blocks[0];
  const got = await keepOutsidePictures(db, memoryBucket().bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot: draft!,
    fetch: otherSites(() => true).fetch,
  });
  assert.equal(got.missed, 1);
  const number = await store.publish(
    site.id,
    'creator-1',
    null,
    undefined,
    [],
    {},
    (snapshot) => withKeptPictures(snapshot, got.kept)
  );
  // Visitors see no picture there; the draft is no different for it.
  const live = await versionSnapshot(site.id, number!);
  assert.equal(live.pages[0].blocks[0].props.avatar, '');
  assert.deepEqual((await store.sinceLive(site.id))?.changes, []);
  assert.deepEqual(await store.discardDraft(site.id, 'creator-1'), {
    ok: false,
    reason: 'nothing',
  });

  // A real edit to the same section is still one, and Discard undoes it
  // while the picture's address stays in the draft.
  assert.ok(
    await store.updateBlock(header.id, { ...header.props, name: 'Renamed' })
  );
  assert.equal((await store.sinceLive(site.id))?.changes.length, 1);
  const discarded = await store.discardDraft(site.id, 'creator-1');
  assert.equal(discarded.ok, true);
  const back = (await store.draft(site.id))!.pages[0].blocks[0].props;
  assert.equal(back.name, 'Kept');
  assert.equal(back.avatar, PHOTO);
  assert.deepEqual((await store.sinceLive(site.id))?.changes, []);
});

test('a background picture left out reads back as the draft had it', () => {
  const single = snapshotOf([], {
    background: { type: 'image', src: BACK, dim: 40 },
    accent: 'plum',
  });
  const layered = snapshotOf(
    [{ id: 'a', type: 'creator-header', props: { avatar: PHOTO } }],
    {
      background: {
        type: 'layers',
        layers: [{ type: 'image', src: BACK }, { type: 'glow' }],
      },
    }
  );
  for (const draft of [single, layered]) {
    const live = withKeptPictures(draft, {});
    assert.notDeepEqual(live.theme, draft.theme);
    assert.deepEqual(unkeptPictures(live, new Map()), draft);
  }
  // With nothing left out, a version keeps no record of it, and an older
  // one is replaced.
  const copied = withKeptPictures(
    { ...single, leftOut: { blocks: { gone: {} } } },
    { [BACK]: `${appUrl}/files/copy-back` }
  );
  assert.equal(copied.leftOut, undefined);
});

test('one publish makes at most MAX_NEW_COPIES copies', async () => {
  const many = Array.from(
    { length: MAX_NEW_COPIES + 3 },
    (_, at) => `https://pics.picture-host.net/${at}.jpg`
  );
  const snapshot = snapshotOf(
    many.map((src, at) => ({
      id: `b${at}`,
      type: 'creator-header',
      props: { avatar: src },
    }))
  );
  const { site } = await siteWith('kept-many', PHOTO);
  const sites = otherSites();
  const got = await keepOutsidePictures(db, memoryBucket().bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot,
    fetch: sites.fetch,
  });
  assert.equal(sites.asked.length, MAX_NEW_COPIES);
  assert.equal(Object.keys(got.kept).length, MAX_NEW_COPIES);
  assert.equal(got.missed, 3);
});

test('pages published before copying get their copies by hand: a dry run reads only', async () => {
  const { store, site } = await siteWith('kept-old', COVER);
  // Published as before: the version shows the other site's address.
  const number = await store.publish(site.id, 'creator-1', null);
  assert.ok(number);
  const { bucket, objects } = memoryBucket();
  const sites = otherSites();
  const sweep = async (run: boolean) => {
    const found = [];
    let after = '';
    for (;;) {
      const page = await keepLivePictures(db, bucket, {
        by: 'admin-1',
        after,
        limit: 2,
        run,
        fetch: sites.fetch,
      });
      found.push(...page.sites);
      if (!page.next) return found;
      after = page.next;
    }
  };

  const dry = (await sweep(false)).find((one) => one.siteId === site.id);
  assert.deepEqual(dry, {
    siteId: site.id,
    version: number,
    outside: 1,
    kept: 0,
    missed: 0,
  });
  assert.deepEqual(sites.asked, []);
  assert.equal(objects.size, 0);
  assert.equal(
    (await versionSnapshot(site.id, number)).pages[0].blocks[0].props.avatar,
    COVER
  );

  const ran = (await sweep(true)).find((one) => one.siteId === site.id);
  assert.equal(ran?.kept, 1);
  const copy = (await versionSnapshot(site.id, number)).pages[0].blocks[0].props
    .avatar;
  assert.match(String(copy), new RegExp(`^${appUrl}/files/`));
  // The same version, the draft untouched, and nothing to discard.
  assert.equal(
    (await store.draft(site.id))?.pages[0].blocks[0].props.avatar,
    COVER
  );
  assert.deepEqual((await store.sinceLive(site.id))?.changes, []);
  // Run again, nothing is left to copy.
  const twice = (await sweep(true)).find((one) => one.siteId === site.id);
  assert.equal(twice?.outside, 0);
});
