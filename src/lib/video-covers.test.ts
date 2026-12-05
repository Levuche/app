// YouTube covers kept with the site's own pictures at publish (#262), so a
// live page loads nothing from Google before Play is pressed. Against a
// local D1 with the real migrations, an in-memory bucket and a stand-in
// for YouTube. Run with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';

const { YouTubeVideo } = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { siteStore } = await import('./db.ts');
const { readyProps } = await import('./blocks.ts');
const { fileUrl, sweepFiles } = await import('./files.ts');
const { appUrl } = await import('./site.ts');
const { coverlessVideos, videoCovers, youtubeCover } =
  await import('./video-covers.ts');

type FileBucket = import('./files.ts').FileBucket;

const dir = mkdtempSync(join(tmpdir(), 'levuche-covers-'));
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

const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];

/** A JPEG of the given size, as YouTube's covers are. */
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

/** An R2 bucket in memory. */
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

/** A stand-in for YouTube's picture server, and the addresses asked for. */
function youtube(answer: (url: string) => Response = () => cover()) {
  const asked: string[] = [];
  const fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    asked.push(url);
    return answer(url);
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}

const cover = () =>
  new Response(jpeg(480, 360), { headers: { 'content-type': 'image/jpeg' } });

const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const OTHER = 'https://youtu.be/9bZkp7q19f0';

/** A site whose home page has these sections, and its store. */
async function siteWith(
  handle: string,
  sections: { type: string; props: Record<string, unknown> }[]
) {
  const store = siteStore(db, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    { type: 'creator-header', props: { name: 'Covers' } },
  ]);
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const added = [];
  for (const { type, props } of sections) {
    const block = await store.addBlock(home.id, type, props);
    assert.ok(block);
    added.push(block);
  }
  return { store, site, home, blocks: added };
}

/** Makes a site's pictures two hours old, past the sweep's grace. */
async function aged(siteId: string) {
  await db
    .prepare(
      `UPDATE files SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours')
       WHERE site_id = ?1`
    )
    .bind(siteId)
    .run();
}

/** The props of a section in a published version. */
async function versionProps(siteId: string, number: number, blockId: string) {
  const row = await db
    .prepare('SELECT snapshot FROM versions WHERE site_id = ?1 AND number = ?2')
    .bind(siteId, number)
    .first<{ snapshot: string }>();
  const snapshot = JSON.parse(row?.snapshot ?? '{}') as {
    pages: { blocks: { id: string; props: Record<string, unknown> }[] }[];
  };
  return snapshot.pages
    .flatMap((page) => page.blocks)
    .find((block) => block.id === blockId)?.props;
}

test('only YouTube sections with no cover of the creator’s are given one', () => {
  const block = (id: string, type: string, props: Record<string, unknown>) => ({
    id,
    type,
    props,
  });
  const found = coverlessVideos({
    pages: [
      {
        blocks: [
          block('a', 'youtube-video', { video: VIDEO, title: 'Song' }),
          block('b', 'youtube-video', { video: VIDEO, poster: '   ' }),
          block('c', 'youtube-video', {
            video: OTHER,
            poster: 'https://app.levuche.com/files/mine',
          }),
          block('d', 'youtube-video', { video: 'not a video' }),
          block('e', 'youtube-video', { video: 42 }),
          block('f', 'vimeo-video', { video: 'https://vimeo.com/1' }),
        ],
      },
    ] as never,
  });
  assert.deepEqual(found, [
    { blockId: 'a', video: VIDEO, id: 'dQw4w9WgXcQ' },
    { blockId: 'b', video: VIDEO, id: 'dQw4w9WgXcQ' },
  ]);
  assert.equal(
    youtubeCover('dQw4w9WgXcQ'),
    'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
  );
});

test('publishing keeps a copy of YouTube’s cover in the version, not the draft, and reuses it', async () => {
  const { store, site, blocks } = await siteWith('covers-one', [
    { type: 'youtube-video', props: { video: VIDEO, title: 'A song' } },
    { type: 'youtube-video', props: { video: VIDEO, title: 'Again' } },
  ]);
  const [first, second] = blocks;
  const { bucket, objects } = memoryBucket();
  const stand = youtube();

  const draft = await store.draft(site.id);
  assert.ok(draft);
  const covers = await videoCovers(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot: draft,
    fetch: stand.fetch,
  });
  // One copy for the one video, for both of its sections.
  assert.deepEqual(stand.asked, [youtubeCover('dQw4w9WgXcQ')]);
  assert.equal(objects.size, 1);
  const poster = covers[first.id]?.poster;
  assert.match(poster ?? '', new RegExp(`^${appUrl}/files/[0-9a-f-]{36}$`));
  assert.deepEqual(covers[second.id], { video: VIDEO, poster });

  assert.equal(
    await store.publish(site.id, 'creator-1', null, undefined, [], covers),
    1
  );
  assert.equal((await versionProps(site.id, 1, first.id))?.poster, poster);
  assert.equal((await versionProps(site.id, 1, second.id))?.poster, poster);
  // The draft is as the creator left it: still no cover of their own.
  const after = await store.blocks((await store.pages(site.id))[0].id);
  assert.equal(after.find((b) => b.id === first.id)?.props.poster, undefined);
  // The live page draws it, and the sweep keeps the picture it shows.
  const live = readyProps(
    'youtube-video',
    (await versionProps(site.id, 1, first.id)) ?? {}
  );
  assert.equal(live.props.poster, poster);
  await aged(site.id);
  assert.equal(await sweepFiles(db, bucket, site.id), 0);
  assert.equal(objects.size, 1);

  // The next publish shows the same copy, with nothing fetched or kept.
  const again = youtube();
  const next = await videoCovers(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot: (await store.draft(site.id))!,
    fetch: again.fetch,
  });
  assert.deepEqual(again.asked, []);
  assert.equal(objects.size, 1);
  assert.deepEqual(next, covers);
});

test('the creator’s own cover is kept, and nothing is fetched for it', async () => {
  const own =
    'https://app.levuche.com/files/00000000-0000-4000-8000-000000000000';
  const { store, site, blocks } = await siteWith('covers-own', [
    {
      type: 'youtube-video',
      props: { video: VIDEO, title: 'Mine', poster: own },
    },
  ]);
  const stand = youtube();
  const covers = await videoCovers(db, memoryBucket().bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot: (await store.draft(site.id))!,
    fetch: stand.fetch,
  });
  assert.deepEqual(covers, {});
  assert.deepEqual(stand.asked, []);
  // Even a cover given for it by mistake doesn't replace the creator's.
  assert.equal(
    await store.publish(site.id, 'creator-1', null, undefined, [], {
      [blocks[0].id]: { video: VIDEO, poster: 'https://app.levuche.com/x' },
    }),
    1
  );
  assert.equal((await versionProps(site.id, 1, blocks[0].id))?.poster, own);
});

test('a cover that can’t be read gives none, and the next publish tries again', async () => {
  const { store, site } = await siteWith('covers-down', [
    { type: 'youtube-video', props: { video: VIDEO, title: 'Down' } },
  ]);
  const snapshot = (await store.draft(site.id))!;
  const { bucket, objects } = memoryBucket();
  for (const answer of [
    () => new Response('busy', { status: 503 }),
    () =>
      new Response('<html></html>', {
        headers: { 'content-type': 'text/html' },
      }),
    () => {
      throw new TypeError('network down');
    },
  ]) {
    const covers = await videoCovers(db, bucket, {
      siteId: site.id,
      by: 'creator-1',
      snapshot,
      fetch: youtube(answer).fetch,
    });
    assert.deepEqual(covers, {});
  }
  assert.equal(objects.size, 0);
  const rows = await db
    .prepare('SELECT count(*) AS n FROM video_covers WHERE site_id = ?1')
    .bind(site.id)
    .first<{ n: number }>();
  assert.equal(rows?.n, 0);

  // A picture that isn't one is turned away by keepPicture, as an upload.
  const svg = await videoCovers(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot,
    fetch: youtube(
      () =>
        new Response('<svg xmlns="http://www.w3.org/2000/svg"/>', {
          headers: { 'content-type': 'image/svg+xml' },
        })
    ).fetch,
  });
  assert.deepEqual(svg, {});

  const back = youtube();
  const covers = await videoCovers(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot,
    fetch: back.fetch,
  });
  assert.equal(back.asked.length, 1);
  assert.equal(Object.keys(covers).length, 1);
});

test('a section whose video changed meanwhile isn’t given the old one’s cover', async () => {
  const { store, site, blocks } = await siteWith('covers-moved', [
    { type: 'youtube-video', props: { video: VIDEO, title: 'Before' } },
  ]);
  const covers = await videoCovers(db, memoryBucket().bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot: (await store.draft(site.id))!,
    fetch: youtube().fetch,
  });
  assert.equal(Object.keys(covers).length, 1);
  // The creator changes the video while Publish is being pressed.
  await store.updateBlock(blocks[0].id, { video: OTHER, title: 'After' });
  assert.equal(
    await store.publish(site.id, 'creator-1', null, undefined, [], covers),
    1
  );
  const props = await versionProps(site.id, 1, blocks[0].id);
  assert.equal(props?.video, OTHER);
  assert.equal(props?.poster, undefined);
});

test('a copy that was swept since is made again', async () => {
  const { store, site } = await siteWith('covers-swept', [
    { type: 'youtube-video', props: { video: VIDEO, title: 'Swept' } },
  ]);
  const snapshot = (await store.draft(site.id))!;
  const { bucket } = memoryBucket();
  const first = await videoCovers(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot,
    fetch: youtube().fetch,
  });
  // Never published, so the sweep takes it once it's an hour old.
  await aged(site.id);
  assert.equal(await sweepFiles(db, bucket, site.id), 1);

  const stand = youtube();
  const second = await videoCovers(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    snapshot,
    fetch: stand.fetch,
  });
  assert.equal(stand.asked.length, 1);
  const [blockId] = Object.keys(first);
  assert.ok(second[blockId]);
  assert.notEqual(second[blockId].poster, first[blockId].poster);
});

test('a video with no cover loads nothing from Google until it’s pressed', () => {
  // As page-blocks.tsx draws it for visitors: the cover, or null for none.
  const html = (poster: string | null) =>
    renderToStaticMarkup(
      createElement(YouTubeVideo, { video: VIDEO, title: 'A song', poster })
    );
  const none = html(null);
  assert.match(none, /data-block="youtube-video"/);
  assert.doesNotMatch(none, /ytimg|googleusercontent|<img/);
  const kept = fileUrl(appUrl, '00000000-0000-4000-8000-000000000000');
  const withCover = html(kept);
  assert.match(withCover, new RegExp(kept.replace(/[.]/g, '\\.')));
  assert.doesNotMatch(withCover, /ytimg/);
  // Left out, ui would show YouTube's own: why visitors never get undefined.
  assert.match(
    renderToStaticMarkup(
      createElement(YouTubeVideo, { video: VIDEO, title: 'A song' })
    ),
    /i\.ytimg\.com/
  );
});
