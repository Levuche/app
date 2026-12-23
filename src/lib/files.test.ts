// Uploads, storage and clean-up of pictures (#24), against a local D1 with
// the real migrations and an in-memory bucket. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from './db.ts';
import {
  copyFontToPublic,
  type FileBucket,
  fileKey,
  finishUpload,
  fontKey,
  keepClip,
  keepFont,
  keepPicture,
  keptFiles,
  startUpload,
  storageUsed,
  storedFile,
  storedFont,
  sweepFiles,
  sweptIfFull,
  withPublicFonts,
} from './files.ts';
import {
  MAX_FONT_BYTES,
  MAX_SITE_FONT_FAMILIES,
  MAX_SITE_FONTS,
  publicFontKey,
} from './fonts.ts';
import { KEPT_VERSION_SQL, KEPT_VERSIONS } from './versions-kept.ts';
import { holds, mp4, MP4_PLACE, webm } from '../test/clips.ts';
import { MAX_CLIP_BYTES } from './clips.ts';
import { MAX_PICTURE_BYTES, MAX_SIDE, SITE_STORAGE_BYTES } from './pictures.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-files-'));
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
  return { bucket, objects };
}

const be32 = (n: number) => [
  n >>> 24,
  (n >> 16) & 0xff,
  (n >> 8) & 0xff,
  n & 0xff,
];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** A small PNG with a place written in it. */
function png(width = 20, height = 10, padding = 0) {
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
    ...chunk('IHDR', [...be32(width), ...be32(height), 8, 6, 0, 0, 0]),
    ...chunk('tEXt', text('Location\0home')),
    ...chunk('IDAT', new Array(padding).fill(7)),
    ...chunk('IEND', []),
  ]);
}

async function newSite(workspaceId: string) {
  const site = await siteStore(db, { workspaceId }).create(workspaceId);
  assert.ok(site);
  return site;
}

async function upload(siteId: string, bytes: Uint8Array, bucket: FileBucket) {
  const started = await startUpload(db, {
    siteId,
    type: 'image/png',
    bytes: bytes.length,
    by: 'creator-1',
  });
  assert.ok('token' in started);
  return finishUpload(db, bucket, started.token, bytes);
}

test('a picture is kept once, without its text data', async () => {
  const site = await newSite('files-once');
  const { bucket, objects } = memoryBucket();
  const picture = png();
  const started = await startUpload(db, {
    siteId: site.id,
    type: 'image/png',
    bytes: picture.length,
    by: 'creator-1',
  });
  assert.ok('token' in started);

  const done = await finishUpload(db, bucket, started.token, picture);
  assert.ok('file' in done);
  assert.equal(done.file.width, 20);
  assert.ok(done.file.bytes < picture.length);
  const kept = objects.get(fileKey(done.file.id));
  assert.ok(kept);
  assert.equal(Buffer.from(kept).includes('Location'), false);
  assert.equal((await storedFile(db, done.file.id))?.type, 'image/png');

  // The address works once.
  assert.deepEqual(await finishUpload(db, bucket, started.token, picture), {
    error: 'expired',
  });
  assert.deepEqual(await finishUpload(db, bucket, 'nope', picture), {
    error: 'expired',
  });
});

/** Sends `bytes` as a clip of `type` (app#999). */
async function uploadClip(
  siteId: string,
  bytes: Uint8Array,
  bucket: FileBucket,
  type = 'video/mp4'
) {
  const started = await startUpload(db, {
    siteId,
    type,
    bytes: bytes.length,
    by: 'creator-1',
    clip: true,
  });
  assert.ok('token' in started);
  return finishUpload(db, bucket, started.token, bytes);
}

test('a clip is kept once, without its place, beside the pictures', async () => {
  const site = await newSite('files-clip');
  const { bucket, objects } = memoryBucket();
  const clip = mp4({ width: 720, height: 1280, seconds: 10 });
  const done = await uploadClip(site.id, clip, bucket);
  assert.ok('file' in done);
  assert.equal(done.file.type, 'video/mp4');
  assert.equal(done.file.width, 720);
  assert.equal(done.file.height, 1280);
  assert.equal(done.file.bytes, clip.length);
  const kept = objects.get(fileKey(done.file.id));
  assert.ok(kept);
  assert.ok(holds(clip, MP4_PLACE));
  assert.ok(!holds(kept, MP4_PLACE));
  assert.equal((await storedFile(db, done.file.id))?.type, 'video/mp4');
  assert.equal(await storageUsed(db, site.id), clip.length);
  // Checked on publish as its pictures are.
  assert.ok((await keptFiles(db, site.id, [done.file.id])).has(done.file.id));

  const webmDone = await uploadClip(site.id, webm(), bucket, 'video/webm');
  assert.ok('file' in webmDone);
  assert.equal(webmDone.file.type, 'video/webm');
});

test('a clip’s type, size and length are checked on the bytes', async () => {
  const site = await newSite('files-clip-checks');
  const { bucket } = memoryBucket();
  // A picture button can't send a clip, or a clip button a picture.
  assert.deepEqual(
    await startUpload(db, {
      siteId: site.id,
      type: 'video/mp4',
      bytes: 100,
      by: 'creator-1',
    }),
    { error: 'wrong-type' }
  );
  assert.deepEqual(
    await startUpload(db, {
      siteId: site.id,
      type: 'image/png',
      bytes: 100,
      by: 'creator-1',
      clip: true,
    }),
    { error: 'wrong-type' }
  );
  assert.deepEqual(
    await startUpload(db, {
      siteId: site.id,
      type: 'video/mp4',
      bytes: MAX_CLIP_BYTES + 1,
      by: 'creator-1',
      clip: true,
    }),
    { error: 'too-big' }
  );
  assert.deepEqual(await uploadClip(site.id, mp4({ seconds: 20 }), bucket), {
    error: 'too-long',
    clip: true,
  });
  assert.deepEqual(await uploadClip(site.id, mp4({ width: 5000 }), bucket), {
    error: 'too-large',
    clip: true,
  });
  // A WebM said to be an MP4, a recording with no length, a picture.
  assert.deepEqual(await uploadClip(site.id, webm(), bucket), {
    error: 'wrong-type',
    clip: true,
  });
  assert.deepEqual(
    await uploadClip(
      site.id,
      webm({ withDuration: false }),
      bucket,
      'video/webm'
    ),
    { error: 'broken', clip: true }
  );
  assert.deepEqual(await uploadClip(site.id, png(), bucket), {
    error: 'wrong-type',
    clip: true,
  });
  // A clip isn't kept as a picture, wherever it comes from.
  assert.deepEqual(
    await keepPicture(db, bucket, {
      siteId: site.id,
      by: 'creator-1',
      bytes: mp4(),
    }),
    { error: 'wrong-type' }
  );
  assert.ok(
    'file' in
      (await keepClip(db, bucket, {
        siteId: site.id,
        by: 'creator-1',
        bytes: mp4(),
      }))
  );
});

test('the type, size and dimensions are checked on the bytes', async () => {
  const site = await newSite('files-checks');
  const { bucket, objects } = memoryBucket();
  const by = 'creator-1';

  assert.deepEqual(
    await startUpload(db, {
      siteId: site.id,
      type: 'image/svg+xml',
      bytes: 10,
      by,
    }),
    { error: 'wrong-type' }
  );
  assert.deepEqual(
    await startUpload(db, {
      siteId: site.id,
      type: 'image/png',
      bytes: MAX_PICTURE_BYTES + 1,
      by,
    }),
    { error: 'too-big' }
  );

  // Said to be a JPEG, sent a PNG.
  const asJpeg = await startUpload(db, {
    siteId: site.id,
    type: 'image/jpeg',
    bytes: 1000,
    by,
  });
  assert.ok('token' in asJpeg);
  assert.deepEqual(await finishUpload(db, bucket, asJpeg.token, png()), {
    error: 'wrong-type',
  });

  // Bigger than it said.
  const small = await startUpload(db, {
    siteId: site.id,
    type: 'image/png',
    bytes: 10,
    by,
  });
  assert.ok('token' in small);
  assert.deepEqual(await finishUpload(db, bucket, small.token, png()), {
    error: 'too-big',
  });

  assert.deepEqual(await upload(site.id, png(5000, 10), bucket), {
    error: 'too-large',
  });
  assert.equal(objects.size, 0);
});

test('a site can fill its storage, and then has to make room', async () => {
  const site = await newSite('files-full');
  const { bucket } = memoryBucket();
  // One big picture, written straight in, nearly fills the site.
  await db
    .prepare(
      `INSERT INTO files (id, site_id, type, bytes, width, height, uploaded_by)
       VALUES (?1, ?2, 'image/png', ?3, 10, 10, 'creator-1')`
    )
    .bind(crypto.randomUUID(), site.id, SITE_STORAGE_BYTES - 100)
    .run();
  assert.equal(await storageUsed(db, site.id), SITE_STORAGE_BYTES - 100);
  assert.deepEqual(
    await startUpload(db, {
      siteId: site.id,
      type: 'image/png',
      bytes: 1000,
      by: 'creator-1',
    }),
    { error: 'full' }
  );
  // Another site isn't affected.
  const other = await newSite('files-full-other');
  assert.ok('file' in (await upload(other.id, png(), bucket)));
});

test('pictures nothing uses are removed, once an hour old', async () => {
  const site = await newSite('files-sweep');
  const store = siteStore(db, { workspaceId: 'files-sweep' });
  const { bucket, objects } = memoryBucket();
  const used = await upload(site.id, png(), bucket);
  const published = await upload(site.id, png(), bucket);
  const unused = await upload(site.id, png(), bucket);
  const fresh = await upload(site.id, png(), bucket);
  assert.ok('file' in used && 'file' in published && 'file' in unused);
  assert.ok('file' in fresh);

  const [home] = await store.pages(site.id);
  const block = await store.addBlock(home.id, 'site-image', {
    src: `https://app.levuche.com/files/${published.file.id}`,
  });
  assert.ok(block);
  assert.equal(await store.publish(site.id, 'creator-1', null), 1);
  // The draft moves on to another picture; version 1 keeps the first.
  assert.ok(
    await store.updateBlock(block.id, {
      src: `https://app.levuche.com/files/${used.file.id}`,
    })
  );

  await db
    .prepare(
      `UPDATE files SET created_at = '2000-01-01T00:00:00.000Z'
       WHERE id IN (?1, ?2, ?3)`
    )
    .bind(used.file.id, published.file.id, unused.file.id)
    .run();
  assert.equal(await sweepFiles(db, bucket, site.id), 1);
  assert.equal(await storedFile(db, unused.file.id), null);
  assert.equal(objects.has(fileKey(unused.file.id)), false);
  for (const kept of [used, published, fresh])
    assert.ok(await storedFile(db, kept.file.id));
});

test('only the last ten versions and the live one keep their pictures (#1201)', async () => {
  const site = await newSite('files-old-versions');
  const store = siteStore(db, { workspaceId: 'files-old-versions' });
  const { bucket } = memoryBucket();
  const old = await upload(site.id, png(), bucket);
  const reported = await upload(site.id, png(), bucket);
  assert.ok('file' in old && 'file' in reported);
  const backdate = (id: string) =>
    db
      .prepare(
        "UPDATE files SET created_at = '2000-01-01T00:00:00.000Z' WHERE id = ?1"
      )
      .bind(id)
      .run();
  await backdate(old.file.id);
  const [home] = await store.pages(site.id);
  const block = await store.addBlock(home.id, 'site-image', {
    src: `https://app.levuche.com/files/${old.file.id}`,
  });
  assert.ok(block);
  assert.equal(await store.publish(site.id, 'creator-1', null), 1);
  // The picture comes out of the draft; version 1 still uses it.
  assert.ok(await store.updateBlock(block.id, { src: '' }));
  for (let number = 2; number <= KEPT_VERSIONS; number++)
    assert.equal(await store.publish(site.id, 'creator-1', null), number);
  // Version 1 is one of the last ten: its picture stays, and it can go back.
  assert.equal(await sweepFiles(db, bucket, site.id), 0);
  assert.ok(await storedFile(db, old.file.id));
  assert.equal(
    (await store.versions(site.id)).find((v) => v.number === 1)?.canGoBack,
    true
  );

  // An eleventh publish: version 1 is too old, so its picture goes.
  const next = KEPT_VERSIONS + 1;
  assert.equal(await store.publish(site.id, 'creator-1', null), next);
  const versions = await store.versions(site.id);
  assert.equal(versions.find((v) => v.number === 1)?.canGoBack, false);
  assert.equal(versions.find((v) => v.number === 2)?.canGoBack, true);
  assert.equal(await store.rollback(site.id, 1), false);
  assert.equal(await sweepFiles(db, bucket, site.id), 1);
  assert.equal(await storedFile(db, old.file.id), null);

  // A report's copy of the page keeps its pictures, however old the
  // version it copied.
  assert.ok(
    await store.updateBlock(block.id, {
      src: `https://app.levuche.com/files/${reported.file.id}`,
    })
  );
  const withPicture = await store.publish(site.id, 'creator-1', null);
  assert.ok(withPicture);
  await db
    .prepare(
      `INSERT INTO reports (id, site_id, handle, path, reason, version, snapshot, visitor)
       SELECT 'report-1201', site_id, 'x', '', 'spam', number, snapshot, 'v'
       FROM versions WHERE site_id = ?1 AND number = ?2`
    )
    .bind(site.id, withPicture)
    .run();
  assert.ok(await store.updateBlock(block.id, { src: '' }));
  for (let i = 0; i < KEPT_VERSIONS; i++)
    assert.ok(await store.publish(site.id, 'creator-1', null));
  assert.equal(await store.rollback(site.id, withPicture), false);
  await backdate(reported.file.id);
  assert.equal(await sweepFiles(db, bucket, site.id), 0);
  assert.ok(await storedFile(db, reported.file.id));
  await db.prepare("DELETE FROM reports WHERE id = 'report-1201'").run();
  assert.equal(await sweepFiles(db, bucket, site.id), 1);
});

test('a discarded draft’s pictures are kept while it can be put back (app#1061)', async () => {
  const site = await newSite('files-discarded');
  const store = siteStore(db, { workspaceId: 'files-discarded' });
  const { bucket } = memoryBucket();
  const tried = await upload(site.id, png(), bucket);
  assert.ok('file' in tried);
  const [home] = await store.pages(site.id);
  assert.equal(await store.publish(site.id, 'creator-1', null), 1);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const block = await store.addBlock(home.id, 'site-image', {
    src: `https://app.levuche.com/files/${tried.file.id}`,
  });
  assert.ok(block);
  await db
    .prepare(
      "UPDATE files SET created_at = '2000-01-01T00:00:00.000Z' WHERE id = ?1"
    )
    .bind(tried.file.id)
    .run();

  // Discarded: nothing in the draft or a version names the picture, but
  // the draft that does can still be put back.
  assert.equal((await store.discardDraft(site.id, 'creator-1')).ok, true);
  assert.equal(await sweepFiles(db, bucket, site.id), 0);
  assert.ok(await storedFile(db, tried.file.id));
  assert.ok(await store.discarded(site.id));

  // The draft moves on: the kept draft and its picture go.
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(await store.addBlock(home.id, 'text', { text: 'On' }));
  assert.equal(await sweepFiles(db, bucket, site.id), 1);
  assert.equal(await storedFile(db, tried.file.id), null);
  const kept = await db
    .prepare('SELECT count(*) AS n FROM discarded_drafts WHERE site_id = ?1')
    .bind(site.id)
    .first<{ n: number }>();
  assert.equal(kept?.n, 0);
});

test('a site’s own sharing picture and icon (C17) are kept while set', async () => {
  const site = await newSite('files-sharing-look');
  const store = siteStore(db, { workspaceId: 'files-sharing-look' });
  const { bucket } = memoryBucket();
  const picture = await upload(site.id, png(), bucket);
  const icon = await upload(site.id, png(), bucket);
  assert.ok('file' in picture && 'file' in icon);
  assert.ok(
    await store.setSharingLook(site.id, {
      picture: `https://app.levuche.com/files/${picture.file.id}`,
      barColor: null,
      icon: `https://app.levuche.com/files/${icon.file.id}`,
    })
  );
  await db
    .prepare(
      `UPDATE files SET created_at = '2000-01-01T00:00:00.000Z'
       WHERE id IN (?1, ?2)`
    )
    .bind(picture.file.id, icon.file.id)
    .run();
  assert.equal(await sweepFiles(db, bucket, site.id), 0);
  // Taken away (never published), they go.
  assert.ok(
    await store.setSharingLook(site.id, {
      picture: null,
      barColor: '#f6f0e6',
      icon: null,
    })
  );
  assert.equal(await sweepFiles(db, bucket, site.id), 2);
});

test('the sweep takes the same pictures as asking every version, in one trip', async () => {
  const site = await newSite('files-sweep-plan');
  const other = await newSite('files-sweep-other');
  const store = siteStore(db, { workspaceId: 'files-sweep-plan' });
  const { bucket } = memoryBucket();
  const [home] = await store.pages(site.id);
  const block = await store.addBlock(home.id, 'site-image', { src: '' });
  assert.ok(block);
  // One picture a version, for more versions than are kept.
  const pictures: string[] = [];
  const picture = async () => {
    const kept = await upload(site.id, png(), bucket);
    assert.ok('file' in kept);
    pictures.push(kept.file.id);
    return kept.file.id;
  };
  const show = async (id: string) =>
    store.updateBlock(block.id, {
      src: `https://app.levuche.com/files/${id}`,
    });
  for (let number = 1; number <= KEPT_VERSIONS + 4; number++) {
    assert.ok(await show(await picture()));
    assert.equal(await store.publish(site.id, 'creator-1', null), number);
  }
  // An old version is live again, the draft shows its own picture, and one
  // was never used at all.
  await db
    .prepare('UPDATE sites SET live_version = 2 WHERE id = ?1')
    .bind(site.id)
    .run();
  assert.ok(await show(await picture()));
  await picture();
  // Another page's unused picture isn't this sweep's business.
  const theirs = await upload(other.id, png(), bucket);
  assert.ok('file' in theirs);
  await db
    .prepare("UPDATE files SET created_at = '2000-01-01T00:00:00.000Z'")
    .run();

  // What the query answered before the kept versions were picked first.
  const { results: before } = await db
    .prepare(
      `SELECT f.id FROM files f WHERE f.site_id = ?1
         AND NOT EXISTS (
           SELECT 1 FROM blocks b JOIN pages p ON p.id = b.page_id
           WHERE p.site_id = ?1 AND instr(b.props, f.id) > 0)
         AND NOT EXISTS (
           SELECT 1 FROM versions v
           WHERE v.site_id = ?1 AND instr(v.snapshot, f.id) > 0
             AND ${KEPT_VERSION_SQL})`
    )
    .bind(site.id)
    .all<{ id: string }>();
  // Versions 1, 3 and 4 are too old; version 2 is live.
  assert.deepEqual(
    before.map((row) => row.id).sort(),
    [pictures[0], pictures[2], pictures[3], pictures.at(-1)!].sort()
  );

  const asked: string[] = [];
  let trips = 0;
  const counted = {
    prepare: (sql: string) => {
      asked.push(sql);
      return db.prepare(sql);
    },
    batch: (statements: Parameters<D1Database['batch']>[0]) => {
      trips++;
      return db.batch(statements);
    },
  } as unknown as D1Database;
  assert.equal(await sweepFiles(counted, bucket, site.id), before.length);
  // One to find them, one to take them away.
  assert.equal(trips, 2);
  for (const id of pictures)
    assert.equal(
      Boolean(await storedFile(db, id)),
      !before.some((row) => row.id === id)
    );
  assert.ok(await storedFile(db, theirs.file.id));

  // The kept versions are read once, not once a picture.
  const searches = asked.filter((sql) => sql.includes('kept'));
  assert.equal(searches.length, 2);
  for (const sql of searches) {
    const { results: plan } = await db
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .bind(site.id, new Date().toISOString())
      .all<{ detail: string }>();
    const steps = plan.map((row) => row.detail).join('\n');
    assert.match(steps, /MATERIALIZE kept/);
    assert.doesNotMatch(steps, /SCAN v\b/);
  }
});

test('an upload with no room left clears out unused files first, then tries again', async () => {
  const { bucket } = memoryBucket();
  const site = await newSite('files-room');
  const unused = await upload(site.id, png(), bucket);
  assert.ok('file' in unused);
  await db
    .prepare(
      `UPDATE files SET created_at = '2000-01-01T00:00:00.000Z', bytes = ?2
       WHERE id = ?1`
    )
    .bind(unused.file.id, SITE_STORAGE_BYTES)
    .run();
  const start = () =>
    startUpload(db, {
      siteId: site.id,
      type: 'image/png',
      bytes: 100,
      by: 'creator-1',
    });
  assert.deepEqual(await start(), { error: 'full' });
  assert.ok('token' in (await sweptIfFull(db, bucket, site.id, start)));
  assert.equal(await storedFile(db, unused.file.id), null);

  // Still no room: the refusal stands, after one more try and no more.
  let tries = 0;
  assert.deepEqual(
    await sweptIfFull(db, bucket, site.id, async () => {
      tries++;
      return { error: 'too-many' };
    }),
    { error: 'too-many' }
  );
  assert.equal(tries, 2);
  // Any other refusal, or a file kept, waits for no sweep.
  for (const answered of [{ error: 'broken' }, { font: 'kept' }]) {
    tries = 0;
    assert.deepEqual(
      await sweptIfFull(db, bucket, site.id, async () => {
        tries++;
        return answered;
      }),
      answered
    );
    assert.equal(tries, 1);
  }
});

test('no upload or publish keeps the creator waiting for the sweep', () => {
  for (const path of [
    'api/uploads/[token]/route.ts',
    'api/sites/[workspaceId]/fonts/route.ts',
    'api/sites/[workspaceId]/fonts/uploads/route.ts',
    '(app)/sites/[workspaceId]/publish/actions.ts',
  ]) {
    const code = readFileSync(
      new URL(`../app/${path}`, import.meta.url),
      'utf8'
    );
    assert.match(code, /after\(\(\) => sweepFiles\(/, path);
    assert.doesNotMatch(code, /await sweepFiles\(/, path);
  }
});

test("a page's own pictures are kept for it, and only for it", async () => {
  const site = await newSite('files-kept');
  const other = await newSite('files-kept-other');
  const { bucket } = memoryBucket();
  const mine = await upload(site.id, png(), bucket);
  const theirs = await upload(other.id, png(), bucket);
  assert.ok('file' in mine && 'file' in theirs);
  const gone = crypto.randomUUID();
  const kept = await keptFiles(db, site.id, [
    mine.file.id,
    mine.file.id,
    theirs.file.id,
    gone,
    'not-an-id',
  ]);
  assert.deepEqual([...kept], [mine.file.id]);
  assert.equal((await keptFiles(db, site.id, [])).size, 0);
});

test('a picture copied from a linked page is kept like an upload (#5)', async () => {
  const site = await newSite('files-copied');
  const { bucket, objects } = memoryBucket();
  const kept = await keepPicture(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    bytes: png(30, 15),
  });
  assert.ok('file' in kept);
  assert.equal(kept.file.siteId, site.id);
  assert.deepEqual([kept.file.width, kept.file.height], [30, 15]);
  // Its text data is out, as with an upload.
  const saved = objects.get(fileKey(kept.file.id));
  assert.ok(saved);
  assert.ok(!Buffer.from(saved).includes('Location'));
  assert.equal((await storedFile(db, kept.file.id))?.id, kept.file.id);

  // Anything that isn't a JPEG, PNG or WebP is turned away.
  assert.deepEqual(
    await keepPicture(db, bucket, {
      siteId: site.id,
      by: 'creator-1',
      bytes: new TextEncoder().encode(
        '<svg xmlns="http://www.w3.org/2000/svg"/>'
      ),
    }),
    { error: 'wrong-type' }
  );
  assert.deepEqual(
    await keepPicture(db, bucket, {
      siteId: site.id,
      by: 'creator-1',
      bytes: png(MAX_SIDE + 1, 10),
    }),
    { error: 'too-large' }
  );
});

/** A test font from src/test/fonts (app#1146). */
const testFont = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`../test/fonts/${name}`, import.meta.url))
  );

/**
 * A small WOFF2 font, or as many bytes as `length` with a WOFF2 header
 * giving that length, for a file too big to keep.
 */
function woff2(length?: number) {
  if (length === undefined) return testFont('bold-italic.woff2');
  const bytes = new Uint8Array(length);
  bytes.set([...text('wOF2'), 0, 1, 0, 0, ...be32(length), 0, 3]);
  return bytes;
}
const WOFF2_BYTES = woff2().length;

test('a font file is kept for a site, and only a font file (C11)', async () => {
  const site = await newSite('fonts-kept');
  const { bucket, objects } = memoryBucket();
  const kept = await keepFont(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    bytes: woff2(),
  });
  assert.ok('font' in kept);
  assert.equal(kept.font.format, 'woff2');
  assert.ok(objects.has(fontKey(kept.font.id)));
  assert.deepEqual(await storedFont(db, kept.font.id), {
    id: kept.font.id,
    format: 'woff2',
    bytes: WOFF2_BYTES,
  });
  // It counts toward the site's storage.
  assert.equal(await storageUsed(db, site.id), WOFF2_BYTES);
  for (const bytes of [
    png(),
    new Uint8Array(),
    new TextEncoder().encode('<svg/>'),
  ])
    assert.deepEqual(
      await keepFont(db, bucket, { siteId: site.id, by: 'creator-1', bytes }),
      { error: bytes.length ? 'wrong-type' : 'too-big' }
    );
  assert.deepEqual(
    await keepFont(db, bucket, {
      siteId: site.id,
      by: 'creator-1',
      bytes: woff2(MAX_FONT_BYTES + 1),
    }),
    { error: 'too-big' }
  );
  assert.equal(await storedFont(db, 'not-an-id'), null);
});

test('a kept font keeps what its file says, and who ticked its licence (app#1146)', async () => {
  const site = await newSite('fonts-details');
  const { bucket } = memoryBucket();
  const kept = await keepFont(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    bytes: testFont('variable.ttf'),
    licenceBy: 'creator-1',
  });
  assert.ok('font' in kept);
  assert.equal(kept.font.format, 'truetype');
  assert.deepEqual(kept.font.info.weight, { from: 100, to: 900 });
  const row = await db
    .prepare(
      `SELECT family, weight_from, weight_to, italic, axes, scripts,
         licence_by, licence_at FROM site_fonts WHERE id = ?1`
    )
    .bind(kept.font.id)
    .first<Record<string, string | number | null>>();
  assert.equal(row?.family, 'Test Variable');
  assert.equal(row?.weight_from, 100);
  assert.equal(row?.weight_to, 900);
  assert.equal(row?.italic, 0);
  assert.deepEqual(JSON.parse(String(row?.scripts)), ['latin', 'devanagari']);
  assert.equal(JSON.parse(String(row?.axes))[0].tag, 'wght');
  assert.equal(row?.licence_by, 'creator-1');
  assert.match(String(row?.licence_at), /^\d{4}-\d\d-\d\dT/);
  // A copy (a showcase's) keeps no tick of its own.
  const copied = await keepFont(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    bytes: testFont('serif.otf'),
  });
  assert.ok('font' in copied);
  const copiedRow = await db
    .prepare('SELECT licence_by, licence_at FROM site_fonts WHERE id = ?1')
    .bind(copied.font.id)
    .first();
  assert.deepEqual(copiedRow, { licence_by: null, licence_at: null });
  // A font its maker doesn't let be embedded, and a broken one, aren't kept.
  assert.deepEqual(
    await keepFont(db, bucket, {
      siteId: site.id,
      by: 'creator-1',
      bytes: testFont('restricted.ttf'),
    }),
    { error: 'restricted' }
  );
  const broken = testFont('bold-italic.ttf').slice(0, 300);
  assert.deepEqual(
    await keepFont(db, bucket, {
      siteId: site.id,
      by: 'creator-1',
      bytes: broken,
    }),
    { error: 'broken' }
  );
});

test('a site keeps at most MAX_SITE_FONTS font files', async () => {
  const site = await newSite('fonts-many');
  const { bucket } = memoryBucket();
  for (let n = 0; n < MAX_SITE_FONTS; n++)
    assert.ok(
      'font' in
        (await keepFont(db, bucket, {
          siteId: site.id,
          by: 'creator-1',
          bytes: woff2(),
        }))
    );
  assert.deepEqual(
    await keepFont(db, bucket, {
      siteId: site.id,
      by: 'creator-1',
      bytes: woff2(),
    }),
    { error: 'too-many' }
  );
});

test('a site keeps at most MAX_SITE_FONT_FAMILIES families, and more styles of one it keeps (app#1147)', async () => {
  const site = await newSite('fonts-families');
  const { bucket } = memoryBucket();
  const keep = () =>
    keepFont(db, bucket, { siteId: site.id, by: 'creator-1', bytes: woff2() });
  const row = (family: string | null) =>
    db
      .prepare(
        `INSERT INTO site_fonts (id, site_id, format, bytes, uploaded_by, family)
         VALUES (?1, ?2, 'woff2', 10, 'creator-1', ?3)`
      )
      .bind(crypto.randomUUID(), site.id, family)
      .run();
  // Fonts kept before their family was read count for nothing.
  await row(null);
  for (let n = 1; n < MAX_SITE_FONT_FAMILIES; n++) await row(`Family ${n}`);
  // The 20th family fits; a 21st doesn't, but another style of one does.
  assert.ok('font' in (await keep()));
  await row('Family 21');
  await db
    .prepare(
      "DELETE FROM site_fonts WHERE site_id = ?1 AND family = 'Test Sans'"
    )
    .bind(site.id)
    .run();
  assert.deepEqual(await keep(), { error: 'too-many-families' });
  await db
    .prepare(
      "UPDATE site_fonts SET family = 'Test Sans' WHERE site_id = ?1 AND family = 'Family 21'"
    )
    .bind(site.id)
    .run();
  assert.ok('font' in (await keep()));
});

test('fonts the theme and versions don’t use are removed, once an hour old', async () => {
  const site = await newSite('fonts-sweep');
  const store = siteStore(db, { workspaceId: 'fonts-sweep' });
  const { bucket, objects } = memoryBucket();
  const keep = () =>
    keepFont(db, bucket, { siteId: site.id, by: 'creator-1', bytes: woff2() });
  const [used, published, unused] = [await keep(), await keep(), await keep()];
  assert.ok('font' in used && 'font' in published && 'font' in unused);
  const face = (id: string) => ({
    family: 'Brand',
    src: `https://app.levuche.com/fonts/${id}.woff2`,
  });
  await store.setTheme(site.id, { fonts: [face(published.font.id)] });
  assert.equal(await store.publish(site.id, 'creator-1', null), 1);
  await store.setTheme(site.id, { fonts: [face(used.font.id)] });
  await db
    .prepare(`UPDATE site_fonts SET created_at = '2000-01-01T00:00:00.000Z'`)
    .run();
  assert.equal(await sweepFiles(db, bucket, site.id), 1);
  assert.equal(await storedFont(db, unused.font.id), null);
  assert.equal(objects.has(fontKey(unused.font.id)), false);
  for (const kept of [used, published])
    assert.ok(await storedFont(db, kept.font.id));
});

test('fonts are kept on fonts.levuche.page too, and taken away with them (app#1148)', async () => {
  const site = await newSite('fonts-public');
  const { bucket: files, objects } = memoryBucket();
  const types = new Map<string, string | undefined>();
  const { bucket: fonts, objects: published } = memoryBucket();
  const recording: FileBucket = {
    ...fonts,
    async put(key, value, options) {
      types.set(key, options?.httpMetadata?.cacheControl);
      return fonts.put(key, value, options);
    },
  };
  const bucket = withPublicFonts(files, recording);
  assert.equal(bucket.publicFonts, true);
  assert.equal(files.publicFonts, undefined);

  const kept = await keepFont(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    bytes: woff2(),
  });
  assert.ok('font' in kept);
  const key = publicFontKey(kept.font.id, 'woff2');
  assert.equal(key, `u/${kept.font.id}.woff2`);
  assert.ok(objects.has(fontKey(kept.font.id)));
  assert.deepEqual(published.get(key), woff2());
  assert.match(types.get(key) ?? '', /immutable/);
  // A picture stays in the files bucket only.
  const picture = await keepPicture(db, bucket, {
    siteId: site.id,
    by: 'creator-1',
    bytes: png(),
  });
  assert.ok('file' in picture && picture.file);
  assert.deepEqual([...published.keys()], [key]);
  // Taking the font away takes it from both.
  await bucket.delete([fontKey(kept.font.id), fileKey(picture.file.id)]);
  assert.equal(objects.has(fontKey(kept.font.id)), false);
  assert.equal(published.size, 0);

  // A font kept before: put there the first time it's asked for, once.
  const before = await keepFont(db, files, {
    siteId: site.id,
    by: 'creator-1',
    bytes: testFont('serif.otf'),
  });
  assert.ok('font' in before);
  const font = { id: before.font.id, format: before.font.format };
  assert.equal(await copyFontToPublic(files, recording, font), true);
  assert.ok(published.has(publicFontKey(font.id, 'opentype')));
  types.clear();
  assert.equal(await copyFontToPublic(files, recording, font), true);
  assert.equal(types.size, 0);
  // One whose file is gone isn't.
  await files.delete(fontKey(font.id));
  published.clear();
  assert.equal(await copyFontToPublic(files, recording, font), false);
});
