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
  checkOutsidePictures,
  isOutsidePicture,
  keepLivePictures,
  keepOutsidePictures,
  MAX_NEW_COPIES,
  outsidePictures,
  picturesLeftOut,
  unkeptPictures,
  withCopiesShown,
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

test('a version says which sections went live without a picture, with their page when there are several (#1500)', () => {
  const header = (id: string, avatar: string) => ({
    id,
    type: 'creator-header',
    props: { name: 'Maya', avatar },
  });
  const one = snapshotOf([header('a', PHOTO), header('b', COVER)]);
  assert.deepEqual(
    picturesLeftOut(withKeptPictures(one, { [COVER]: UPLOAD })),
    [{ blockId: 'a', label: 'Profile' }]
  );
  const several = {
    ...one,
    theme: { background: { type: 'image', src: BACK } },
    pages: [
      {
        ...one.pages[0],
        id: 'p1',
        title: 'Home',
        blocks: [header('a', PHOTO)],
      },
      {
        ...one.pages[0],
        id: 'p2',
        title: 'Shop',
        blocks: [header('b', COVER)],
      },
    ],
  } as SiteSnapshot;
  assert.deepEqual(picturesLeftOut(withKeptPictures(several, {})), [
    { blockId: 'a', label: 'Profile', page: { id: 'p1', title: 'Home' } },
    { blockId: 'b', label: 'Profile', page: { id: 'p2', title: 'Shop' } },
    { blockId: null, label: 'Background' },
  ]);
  assert.deepEqual(
    picturesLeftOut(
      withKeptPictures(several, {
        [PHOTO]: UPLOAD,
        [COVER]: UPLOAD,
        [BACK]: UPLOAD,
      })
    ),
    []
  );
});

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
  assert.deepEqual(got, {
    kept: {},
    missed: 1,
    left: [{ address: PHOTO, reason: 'refused', status: 503 }],
  });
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
  assert.deepEqual(
    got.left,
    many.slice(MAX_NEW_COPIES).map((address) => ({ address, reason: 'later' }))
  );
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
        mode: run ? 'run' : 'count',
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
    left: [],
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

/** Other sites that answer each address as `answers` says, a JPEG else. */
function pictureHosts(answers: Record<string, () => Response | never>) {
  const asked: string[] = [];
  const fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    asked.push(url);
    const answer = answers[url];
    if (answer) return answer();
    return new Response(jpeg(), { headers: { 'content-type': 'image/jpeg' } });
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}

/** A live site showing each of `avatars` in a header of its own. */
async function liveSiteWith(handle: string, avatars: string[]) {
  const store = siteStore(db, { workspaceId: `ws-${handle}` });
  const site = await store.create(
    handle,
    avatars.map((avatar, at) => ({
      type: 'creator-header',
      props: { name: `Kept ${at}`, avatar },
    }))
  );
  assert.ok(site);
  // Published as before copying: the version shows the addresses.
  const number = await store.publish(site.id, 'creator-1', null);
  assert.ok(number);
  return { store, site, number };
}

/** keepLivePictures over every live site, and this one's answer. */
async function everyLiveSite(
  siteId: string,
  options: {
    mode: 'count' | 'check' | 'run';
    bucket: FileBucket;
    fetch: typeof globalThis.fetch;
  }
) {
  let after = '';
  for (;;) {
    const page = await keepLivePictures(db, options.bucket, {
      by: 'admin-1',
      after,
      limit: 10,
      mode: options.mode,
      fetch: options.fetch,
    });
    const mine = page.sites.find((one) => one.siteId === siteId);
    if (mine) return mine;
    assert.ok(page.next, 'the site is live');
    after = page.next;
  }
}

const avatars = (snapshot: SiteSnapshot) =>
  snapshot.pages[0].blocks.map((block) => block.props.avatar);

const count = async (sql: string, siteId: string) =>
  (await db.prepare(sql).bind(siteId).first<{ n: number }>())?.n ?? 0;

/** Addresses on hosts no other test uses, each answered its own way. */
const ODD = {
  fine: 'https://fine.odd-pictures.net/a.jpg',
  gif: 'https://gif.odd-pictures.net/a.gif',
  svg: 'https://svg.odd-pictures.net/a.svg',
  big: 'https://big.odd-pictures.net/a.jpg',
  gone: 'https://gone.odd-pictures.net/a.jpg',
  slow: 'https://slow.odd-pictures.net/a.jpg',
  page: 'https://page.odd-pictures.net/a',
};
const GIF = new Uint8Array([...text('GIF89a'), 1, 0, 1, 0, 0, 0, 0]);
const oddHosts = (slowAnswers = true) =>
  pictureHosts({
    [ODD.gif]: () =>
      new Response(GIF, { headers: { 'content-type': 'image/gif' } }),
    [ODD.svg]: () =>
      new Response('<svg xmlns="http://www.w3.org/2000/svg"/>', {
        headers: { 'content-type': 'image/svg+xml' },
      }),
    [ODD.big]: () =>
      new Response(jpeg(), {
        headers: {
          'content-type': 'image/jpeg',
          'content-length': String(6 * 1024 * 1024),
        },
      }),
    [ODD.gone]: () => new Response('gone', { status: 404 }),
    ...(slowAnswers
      ? {
          [ODD.slow]: () => {
            throw new DOMException('timed out', 'TimeoutError');
          },
        }
      : {}),
    [ODD.page]: () =>
      new Response('<html></html>', {
        headers: { 'content-type': 'text/html' },
      }),
  });

test('the one-time run keeps a picture it can’t copy on the live page, and says why', async () => {
  const all = Object.values(ODD);
  const { store, site, number } = await liveSiteWith('kept-odd', all);
  const { bucket, objects } = memoryBucket();

  const ran = await everyLiveSite(site.id, {
    mode: 'run',
    bucket,
    fetch: oddHosts().fetch,
  });
  assert.equal(ran.outside, all.length);
  assert.equal(ran.kept, 1);
  assert.equal(ran.missed, all.length - 1);
  assert.deepEqual(
    [...ran.left].sort((a, b) => a.address.localeCompare(b.address)),
    [
      { address: ODD.big, reason: 'too-big' },
      { address: ODD.gif, reason: 'wrong-type' },
      { address: ODD.gone, reason: 'refused', status: 404 },
      { address: ODD.page, reason: 'not-a-picture' },
      { address: ODD.slow, reason: 'unreachable' },
      { address: ODD.svg, reason: 'wrong-type' },
    ]
  );
  assert.equal(objects.size, 1);

  // The same version: the copy shows, and every other picture is just as
  // it was, not left out.
  const live = await versionSnapshot(site.id, number);
  const shown = avatars(live);
  assert.match(String(shown[0]), new RegExp(`^${appUrl}/files/`));
  assert.deepEqual(shown.slice(1), all.slice(1));
  assert.equal(live.leftOut, undefined);
  // Nothing for the creator to discard, and their draft untouched.
  assert.deepEqual((await store.sinceLive(site.id))?.changes, []);
  assert.deepEqual(avatars((await store.draft(site.id))!), all);
});

test('running again tries only what is still on another site', async () => {
  const many = Array.from(
    { length: MAX_NEW_COPIES + 2 },
    (_, at) => `https://many.again-pictures.net/${at}.jpg`
  );
  const slow = 'https://slow.again-pictures.net/a.jpg';
  const { site, number } = await liveSiteWith('kept-again', [slow, ...many]);
  const { bucket } = memoryBucket();

  const down = pictureHosts({
    [slow]: () => {
      throw new DOMException('timed out', 'TimeoutError');
    },
  });
  const first = await everyLiveSite(site.id, {
    mode: 'run',
    bucket,
    fetch: down.fetch,
  });
  assert.equal(first.kept, MAX_NEW_COPIES - 1);
  assert.deepEqual(first.left, [
    { address: slow, reason: 'unreachable' },
    { address: many[MAX_NEW_COPIES - 1], reason: 'later' },
    { address: many[MAX_NEW_COPIES], reason: 'later' },
    { address: many[MAX_NEW_COPIES + 1], reason: 'later' },
  ]);
  const between = avatars(await versionSnapshot(site.id, number));
  assert.equal(between[0], slow);
  assert.deepEqual(between.slice(-3), many.slice(-3));

  // The host answers now: only the four still outside are asked for.
  const up = pictureHosts({});
  const second = await everyLiveSite(site.id, {
    mode: 'run',
    bucket,
    fetch: up.fetch,
  });
  assert.equal(second.outside, 4);
  assert.equal(second.kept, 4);
  assert.deepEqual(second.left, []);
  assert.deepEqual(
    up.asked.filter((url) => url.includes('again-pictures')).sort(),
    [slow, ...many.slice(-3)].sort()
  );
  const after = avatars(await versionSnapshot(site.id, number));
  for (const shown of after)
    assert.match(String(shown), new RegExp(`^${appUrl}/files/`));

  // And a third run has nothing left to do.
  const third = await everyLiveSite(site.id, {
    mode: 'run',
    bucket,
    fetch: up.fetch,
  });
  assert.deepEqual(
    { outside: third.outside, kept: third.kept, left: third.left },
    { outside: 0, kept: 0, left: [] }
  );
});

test('a check says which pictures couldn’t be copied, and writes nothing', async () => {
  const all = Object.values(ODD);
  const { site, number } = await liveSiteWith('kept-check', all);
  const { bucket, objects } = memoryBucket();
  const before = await versionSnapshot(site.id, number);
  const hosts = oddHosts();

  const checked = await everyLiveSite(site.id, {
    mode: 'check',
    bucket,
    fetch: hosts.fetch,
  });
  assert.equal(checked.outside, all.length);
  assert.equal(checked.kept, 1);
  assert.deepEqual(checked.left.map((one) => one.reason).sort(), [
    'not-a-picture',
    'refused',
    'too-big',
    'unreachable',
    'wrong-type',
    'wrong-type',
  ]);
  // Each was fetched, yet nothing was kept or written.
  for (const address of all) assert.ok(hosts.asked.includes(address));
  assert.equal(objects.size, 0);
  assert.equal(
    await count('SELECT COUNT(*) AS n FROM files WHERE site_id = ?1', site.id),
    0
  );
  assert.equal(
    await count(
      'SELECT COUNT(*) AS n FROM kept_pictures WHERE site_id = ?1',
      site.id
    ),
    0
  );
  assert.deepEqual(await versionSnapshot(site.id, number), before);

  // Counting only still fetches nothing.
  const quiet = pictureHosts({});
  const counted = await everyLiveSite(site.id, {
    mode: 'count',
    bucket,
    fetch: quiet.fetch,
  });
  assert.deepEqual(
    { kept: counted.kept, missed: counted.missed, left: counted.left },
    { kept: 0, missed: 0, left: [] }
  );
  assert.deepEqual(quiet.asked, []);
});

test('a check counts a picture that already has a copy, and one past the site’s room as full', async () => {
  const { site } = await liveSiteWith('kept-check-room', [ODD.fine]);
  const pictures = withCopiesShown(
    snapshotOf([
      { id: 'a', type: 'creator-header', props: { avatar: ODD.fine } },
    ]),
    {}
  );
  // Copied once: the check finds the copy and fetches nothing.
  await keepOutsidePictures(db, memoryBucket().bucket, {
    siteId: site.id,
    by: 'admin-1',
    snapshot: pictures,
    fetch: pictureHosts({}).fetch,
  });
  const quiet = pictureHosts({});
  const copied = await checkOutsidePictures(db, {
    siteId: site.id,
    snapshot: pictures,
    fetch: quiet.fetch,
  });
  assert.deepEqual(copied, { copyable: 1, left: [] });
  assert.deepEqual(quiet.asked, []);

  // A site with no room left.
  const { site: full } = await liveSiteWith('kept-check-full', [ODD.fine]);
  await db
    .prepare(
      `INSERT INTO files (id, site_id, type, bytes, width, height, uploaded_by)
       VALUES (?1, ?2, 'image/jpeg', ?3, 1, 1, 'creator-1')`
    )
    .bind(crypto.randomUUID(), full.id, 1024 * 1024 * 1024)
    .run();
  const room = await checkOutsidePictures(db, {
    siteId: full.id,
    snapshot: pictures,
    fetch: pictureHosts({}).fetch,
  });
  assert.deepEqual(room, {
    copyable: 0,
    left: [{ address: ODD.fine, reason: 'full' }],
  });
});

test('the one-time run keeps what a version left out before, and only swaps copies', () => {
  const leftOut = { blocks: { b: { avatar: PHOTO } } };
  const snapshot = {
    ...snapshotOf(
      [
        { id: 'a', type: 'creator-header', props: { avatar: COVER } },
        { id: 'b', type: 'creator-header', props: { avatar: PHOTO } },
      ],
      { background: { type: 'image', src: BACK } }
    ),
    leftOut,
  } as SiteSnapshot;
  const shown = withCopiesShown(snapshot, { [COVER]: UPLOAD });
  assert.deepEqual(avatars(shown), [UPLOAD, PHOTO]);
  assert.deepEqual(shown.theme.background, { type: 'image', src: BACK });
  assert.deepEqual(shown.leftOut, leftOut);
});
