// The fonts checker's queue work (app#1145), with a stand-in container,
// against a local D1 with the real migrations and an in-memory bucket. The
// container's own checks are tested in container/test_check_font.py.
// Run with `npm test`.
import '../../src/test/load-ui.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import type { FileBucket } from '../../src/lib/files.ts';

const { siteStore } = await import('../../src/lib/db.ts');
const { fontUploadKey } = await import('../../src/lib/files.ts');
const { finishFontUpload, fontUploadStatus, startFontUpload } =
  await import('../../src/lib/font-uploads.ts');
const { askChecker, CHECK_TRIES, checkUpload } = await import('./worker.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-font-checker-'));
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
    readFileSync(new URL(`../../src/test/fonts/${name}`, import.meta.url))
  );

/** A stand-in for the container that answers as `answer` says. */
const checker = (answer: () => Response | Promise<Response>) => ({
  sent: 0,
  async fetch() {
    this.sent++;
    return answer();
  },
});

/** An upload on the queue: started, its file in the bucket, checking. */
async function queued(name: string) {
  const site = await siteStore(db, { workspaceId: name }).create(name);
  assert.ok(site);
  const { bucket, objects } = memoryBucket();
  const font = testFont('bold-italic.ttf');
  const started = await startFontUpload(db, {
    siteId: site.id,
    by: 'creator-1',
    bytes: font.length,
  });
  assert.ok('id' in started);
  objects.set(fontUploadKey(started.id), font);
  const queue = { async send() {} };
  await finishFontUpload(
    db,
    bucket,
    { siteId: site.id, id: started.id },
    queue
  );
  const env = { DB: db, FILES: bucket, FONT_CHECKER: undefined as never };
  return { siteId: site.id, id: started.id, env, objects };
}

test('the container’s WOFF2 is what the page keeps', async () => {
  const upload = await queued('checker-kept');
  const container = checker(
    () => new Response(testFont('bold-italic.woff2'), { status: 200 })
  );
  assert.equal(await checkUpload(upload.env, upload.id, 1, container), 'done');
  const status = await fontUploadStatus(db, upload.siteId, upload.id);
  assert.ok(status?.status === 'done');
  assert.equal(status.face.format, 'woff2');
  assert.equal(upload.objects.has(fontUploadKey(upload.id)), false);
});

test('the container’s refusal reaches the creator', async () => {
  const upload = await queued('checker-refused');
  const container = checker(() =>
    Response.json({ reason: 'restricted' }, { status: 422 })
  );
  assert.equal(await checkUpload(upload.env, upload.id, 1, container), 'done');
  assert.deepEqual(await fontUploadStatus(db, upload.siteId, upload.id), {
    id: upload.id,
    status: 'refused',
    reason: 'restricted',
  });
  assert.equal(upload.objects.has(fontUploadKey(upload.id)), false);
});

test('a container that can’t answer is tried again, then the font is kept as sent', async () => {
  const upload = await queued('checker-down');
  const container = checker(() => {
    throw new Error('not started');
  });
  for (let attempt = 1; attempt < CHECK_TRIES; attempt++)
    assert.equal(
      await checkUpload(upload.env, upload.id, attempt, container),
      'retry'
    );
  assert.deepEqual(await fontUploadStatus(db, upload.siteId, upload.id), {
    id: upload.id,
    status: 'checking',
  });
  assert.equal(
    await checkUpload(upload.env, upload.id, CHECK_TRIES, container),
    'done'
  );
  const status = await fontUploadStatus(db, upload.siteId, upload.id);
  assert.ok(status?.status === 'done');
  assert.equal(status.face.format, 'truetype');
});

test('an answer the app doesn’t know counts as a failed try', async () => {
  assert.deepEqual(
    await askChecker(
      checker(() => Response.json({ reason: 'whatever' }, { status: 422 })),
      new Uint8Array(4)
    ),
    { failed: true }
  );
  assert.deepEqual(
    await askChecker(
      checker(() => new Response('', { status: 500 })),
      new Uint8Array(4)
    ),
    { failed: true }
  );
});
