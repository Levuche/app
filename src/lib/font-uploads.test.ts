// Font uploads straight to the bucket (app#1144), checked and kept, with a
// page's hourly limit (app#1147), against a local D1 with the real
// migrations and an in-memory bucket. Run with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from './db.ts';
import {
  type FileBucket,
  fontKey,
  fontUploadKey,
  storageUsed,
  sweepFiles,
} from './files.ts';
import type { FontQueue } from './font-uploads.ts';
import { usableFontQueue } from './font-queue.ts';
import { FONT_UPLOADS_PER_HOUR, MAX_FONT_UPLOAD_BYTES } from './fonts.ts';

const {
  finishFontUpload,
  fontUploadStatus,
  processFontUpload,
  receiveFontUpload,
  startFontUpload,
} = await import('./font-uploads.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-font-uploads-'));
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

const testFont = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`../test/fonts/${name}`, import.meta.url))
  );

async function newSite(workspaceId: string) {
  const site = await siteStore(db, { workspaceId }).create(workspaceId);
  assert.ok(site);
  return site;
}

test('a font sent to the app’s own address is checked and kept, once', async () => {
  const site = await newSite('font-upload-own');
  const { bucket, objects } = memoryBucket();
  const font = testFont('variable.woff2');
  const started = await startFontUpload(db, {
    siteId: site.id,
    by: 'creator-1',
    bytes: font.length,
    name: 'My Sans',
  });
  assert.ok('token' in started);
  assert.deepEqual(await fontUploadStatus(db, site.id, started.id), {
    id: started.id,
    status: 'waiting',
  });
  // It counts against the page's room while it's on its way.
  assert.equal(await storageUsed(db, site.id), font.length);
  const received = await receiveFontUpload(db, bucket, started.token, font);
  assert.deepEqual(received, { id: started.id, siteId: site.id });
  assert.ok(objects.has(fontUploadKey(started.id)));
  // The address works once.
  assert.deepEqual(await receiveFontUpload(db, bucket, started.token, font), {
    error: 'expired',
  });
  const done = await finishFontUpload(db, bucket, received);
  assert.equal(done?.status, 'done');
  assert.ok(done?.status === 'done');
  assert.equal(done.face.family, 'My Sans');
  assert.equal(done.face.weight, 100);
  assert.equal(done.face.weightTo, 900);
  assert.deepEqual(done.found.scripts, ['latin', 'devanagari']);
  // The sent file is gone and the kept one is where fonts live.
  assert.equal(objects.has(fontUploadKey(started.id)), false);
  const kept = await db
    .prepare('SELECT id, licence_by FROM site_fonts WHERE site_id = ?1')
    .bind(site.id)
    .first<{ id: string; licence_by: string }>();
  assert.equal(kept?.licence_by, 'creator-1');
  assert.ok(objects.has(fontKey(kept!.id)));
  // Asking again answers the same, and another site can't see it.
  assert.deepEqual(await finishFontUpload(db, bucket, received), done);
  assert.equal(await fontUploadStatus(db, 'another-site', started.id), null);
});

test('a font sent to a presigned address is checked once it’s there, or on the queue', async () => {
  const site = await newSite('font-upload-direct');
  const { bucket, objects } = memoryBucket();
  const font = testFont('bold-italic.ttf');
  const start = async () => {
    const started = await startFontUpload(db, {
      siteId: site.id,
      by: 'creator-1',
      bytes: font.length,
    });
    assert.ok('id' in started);
    return started.id;
  };
  // Said to be sent, but nothing is there.
  const lost = await start();
  assert.deepEqual(
    await finishFontUpload(db, bucket, { siteId: site.id, id: lost }),
    {
      id: lost,
      status: 'refused',
      reason: 'expired',
    }
  );
  // Bigger than it said.
  const bigger = await start();
  objects.set(fontUploadKey(bigger), new Uint8Array(font.length + 1));
  assert.equal(
    (await finishFontUpload(db, bucket, { siteId: site.id, id: bigger }))
      ?.status,
    'refused'
  );
  // On the queue: it waits there, then is kept as the checker made it.
  const queued: string[] = [];
  const queue: FontQueue = {
    async send({ id }) {
      queued.push(id);
    },
  };
  const id = await start();
  objects.set(fontUploadKey(id), font);
  assert.deepEqual(
    await finishFontUpload(db, bucket, { siteId: site.id, id }, queue),
    {
      id,
      status: 'checking',
    }
  );
  assert.deepEqual(queued, [id]);
  assert.deepEqual(await fontUploadStatus(db, site.id, id), {
    id,
    status: 'checking',
  });
  const done = await processFontUpload(db, bucket, id, {
    bytes: testFont('bold-italic.woff2'),
  });
  assert.ok(done.status === 'done');
  assert.equal(done.face.format, 'woff2');
  assert.equal(done.face.family, 'Test Sans');
  assert.equal(done.face.style, 'italic');
  assert.equal(objects.has(fontUploadKey(id)), false);
});

test('fonts the page can’t use are refused with a reason', async () => {
  const site = await newSite('font-upload-refused');
  const { bucket } = memoryBucket();
  const send = async (bytes: Uint8Array) => {
    const started = await startFontUpload(db, {
      siteId: site.id,
      by: 'creator-1',
      bytes: bytes.length,
    });
    assert.ok('token' in started);
    const received = await receiveFontUpload(db, bucket, started.token, bytes);
    assert.ok('id' in received);
    const status = await finishFontUpload(db, bucket, received);
    return status?.status === 'refused' ? status.reason : status?.status;
  };
  assert.equal(await send(testFont('restricted.ttf')), 'restricted');
  assert.equal(await send(testFont('bold-italic.ttf').slice(0, 300)), 'broken');
  assert.equal(await send(new Uint8Array([1, 2, 3, 4, 5])), 'wrong-type');
  // Too big to keep as it was sent, until the checker makes it smaller.
  assert.equal(await send(new Uint8Array(2 * 1024 * 1024 + 1)), 'needs-woff2');
  // Bigger than it said it would be.
  const started = await startFontUpload(db, {
    siteId: site.id,
    by: 'creator-1',
    bytes: 10,
  });
  assert.ok('token' in started);
  assert.deepEqual(
    await receiveFontUpload(db, bucket, started.token, new Uint8Array(11)),
    { error: 'too-big' }
  );
  assert.deepEqual(await fontUploadStatus(db, site.id, started.id), {
    id: started.id,
    status: 'refused',
    reason: 'too-big',
  });
});

test('a page starts at most FONT_UPLOADS_PER_HOUR uploads an hour, of up to 10 MB', async () => {
  const site = await newSite('font-upload-rate');
  const { bucket, objects } = memoryBucket();
  const start = (bytes: number) =>
    startFontUpload(db, { siteId: site.id, by: 'creator-1', bytes });
  assert.deepEqual(await start(MAX_FONT_UPLOAD_BYTES + 1), {
    error: 'too-big',
  });
  // An empty file is said to be empty, not too big.
  assert.deepEqual(await start(0), { error: 'empty' });
  assert.deepEqual(await start(-1), { error: 'too-big' });
  assert.ok('id' in (await start(MAX_FONT_UPLOAD_BYTES)));
  for (let n = 1; n < FONT_UPLOADS_PER_HOUR; n++)
    assert.ok('id' in (await start(100)));
  assert.deepEqual(await start(100), { error: 'busy' });
  // An hour on, the page can upload again; a day on, the rows and any file
  // left behind are cleared.
  await db
    .prepare(
      "UPDATE font_uploads SET created_at = '2000-01-01T00:00:00.000Z', expires_at = '2000-01-01T00:10:00.000Z' WHERE site_id = ?1"
    )
    .bind(site.id)
    .run();
  const old = await db
    .prepare('SELECT id FROM font_uploads WHERE site_id = ?1 LIMIT 1')
    .bind(site.id)
    .first<{ id: string }>();
  objects.set(fontUploadKey(old!.id), new Uint8Array(5));
  const again = await start(100);
  assert.ok('id' in again);
  // Expired uploads take no room.
  assert.equal(await storageUsed(db, site.id), 100);
  await sweepFiles(db, bucket, site.id);
  const left = await db
    .prepare('SELECT COUNT(*) AS n FROM font_uploads WHERE site_id = ?1')
    .bind(site.id)
    .first<{ n: number }>();
  assert.equal(left?.n, 1);
  assert.equal(objects.has(fontUploadKey(old!.id)), false);
});

test('a typed name a page can’t use is refused at the start, never dropped for the file’s own', async () => {
  const site = await newSite('font-upload-names');
  const start = (name: string | undefined) =>
    startFontUpload(db, { siteId: site.id, by: 'creator-1', bytes: 100, name });
  for (const name of [
    '<b>x</b>',
    'Inter"}body{display:none',
    'A'.repeat(41),
    'Inter, serif',
    '-Inter',
  ])
    assert.deepEqual(await start(name), { error: 'bad-name' }, name);
  // Nothing was started for them, so they don't count against the hour.
  const { n } = (await db
    .prepare('SELECT COUNT(*) AS n FROM font_uploads WHERE site_id = ?1')
    .bind(site.id)
    .first<{ n: number }>())!;
  assert.equal(n, 0);
  // No name, or only spaces, means the file's own; names in any script do.
  for (const name of [
    undefined,
    '',
    '   ',
    'Inter Tight',
    'Größe 字体',
    'नोटो सान्स',
  ])
    assert.ok('id' in (await start(name)), String(name));
});

test('a font refused for its name is taken away at once, and scrambled outlines are refused', async () => {
  const site = await newSite('font-upload-tidy');
  const { bucket, objects } = memoryBucket();
  const send = async (font: Uint8Array) => {
    const started = await startFontUpload(db, {
      siteId: site.id,
      by: 'creator-1',
      bytes: font.length,
    });
    assert.ok('token' in started);
    const received = await receiveFontUpload(db, bucket, started.token, font);
    assert.ok('id' in received);
    return finishFontUpload(db, bucket, received);
  };
  const kept = async () =>
    (await db
      .prepare('SELECT COUNT(*) AS n FROM site_fonts WHERE site_id = ?1')
      .bind(site.id)
      .first<{ n: number }>())!.n;
  const table = (font: Uint8Array, tag: string) => {
    const view = new DataView(font.buffer);
    for (let i = 0; i < view.getUint16(4); i++) {
      const at = 12 + i * 16;
      if (String.fromCharCode(...font.subarray(at, at + 4)) === tag)
        return {
          offset: view.getUint32(at + 8),
          length: view.getUint32(at + 12),
        };
    }
    throw new Error(`no ${tag} table`);
  };
  // A file whose name table holds no family: nothing can name it, so the
  // kept copy goes at once and not at the next sweep.
  const nameless = testFont('bold-italic.ttf');
  const names = table(nameless, 'name');
  const view = new DataView(nameless.buffer);
  for (let r = 0; r < view.getUint16(names.offset + 2); r++)
    view.setUint16(names.offset + 6 + r * 12 + 6, 250);
  const refused = await send(nameless);
  assert.equal(refused?.status, 'refused');
  assert.ok(refused?.status === 'refused');
  assert.equal(refused.reason, 'no-name');
  assert.equal(await kept(), 0);
  assert.deepEqual([...objects.keys()], []);
  // Every table in place, the outlines overwritten: refused as broken.
  const scrambled = testFont('bold-italic.ttf');
  const glyf = table(scrambled, 'glyf');
  for (let at = glyf.offset + 16; at < glyf.offset + glyf.length - 16; at += 3)
    scrambled[at] ^= 0xa5;
  const broken = await send(scrambled);
  assert.ok(broken?.status === 'refused');
  assert.equal(broken.reason, 'broken');
  assert.equal(await kept(), 0);
  assert.deepEqual([...objects.keys()], []);
  // The same file untouched is kept.
  const good = await send(testFont('bold-italic.ttf'));
  assert.equal(good?.status, 'done');
  assert.equal(await kept(), 1);
});

test('FONT_CHECKS=worker checks fonts in the app even with the queue bound', () => {
  const queue: FontQueue = { send: async () => {} };
  assert.equal(usableFontQueue(queue, undefined), queue);
  assert.equal(usableFontQueue(queue, ''), queue);
  assert.equal(usableFontQueue(queue, 'worker'), null);
  assert.equal(usableFontQueue(undefined, undefined), null);
  assert.equal(usableFontQueue(null, 'worker'), null);
});
