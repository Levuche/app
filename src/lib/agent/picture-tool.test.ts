// upload_picture (picture-tool.ts) against a local D1 with the real
// migrations and a bucket in memory: a public picture is kept with its
// camera and location data out, the same request_key answers with the same
// picture, and what isn't a picture, or isn't public, is refused. Pictures
// are served by a stand-in fetch, never the web. Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import type { FileBucket } from '../files.ts';
import { fileUrl } from '../files.ts';
import { appUrl } from '../site.ts';
import { uploadPicture } from './picture-tool.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-picture-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const VIEWING = 'd'.repeat(24);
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
  assert.ok(await siteStore(db, { workspaceId: MINE }).create('maya'));
  assert.ok(await siteStore(db, { workspaceId: VIEWING }).create('mayaviews'));
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const workspace = {
  get: async (id: string) => ({ _id: id, name: id }) as IWorkspace,
  permissions: async (id: string) => ({
    role: id === VIEWING ? 'viewer' : 'editor',
    isOwner: false,
    permissions: id === MINE ? ['app:site:edit', 'app:site:publish'] : [],
  }),
} as unknown as ScopedActions['workspace'];

const ctx = () =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read', 'sites:edit'],
      claims: { client_id: 'c1' },
    },
    custom: { db, files: bucket },
  }) as never;

const be32 = (n: number) => [
  n >>> 24,
  (n >> 16) & 0xff,
  (n >> 8) & 0xff,
  n & 0xff,
];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** A small PNG with a place written in it. */
function png() {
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
    ...chunk('tEXt', text('Location\0home')),
    ...chunk('IDAT', []),
    ...chunk('IEND', []),
  ]);
}

/** Runs a call with the web replaced: these addresses answer, no others. */
async function withWeb<T>(run: () => Promise<T>) {
  const real = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === 'https://photos.levuche-test.com/maya.png') {
      asked += 1;
      return new Response(png(), { headers: { 'content-type': 'image/png' } });
    }
    if (url === 'https://photos.levuche-test.com/page.html')
      return new Response('<html></html>', {
        headers: { 'content-type': 'text/html' },
      });
    return real(input);
  }) as typeof fetch;
  try {
    return { result: await run(), asked: () => asked };
  } finally {
    globalThis.fetch = real;
  }
}

const upload = (input: unknown) =>
  uploadPicture.execute(input as never, ctx()) as Promise<{
    picture: { address: string; type: string; width: number };
  }>;

async function fails(input: unknown, code: string) {
  await assert.rejects(
    () => withWeb(() => upload(input)),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}

test('a public picture is kept, without its place, and the same key gives it again', async () => {
  const sent = {
    site_id: MINE,
    url: 'https://photos.levuche-test.com/maya.png',
    request_key: 'maya-1',
  };
  const first = await withWeb(() => upload(sent));
  const { picture } = first.result;
  assert.equal(picture.type, 'image/png');
  assert.equal(picture.width, 20);
  assert.ok(picture.address.startsWith(fileUrl(appUrl, '')));
  const id = picture.address.slice(fileUrl(appUrl, '').length);
  const kept = objects.get(`files/${id}`);
  assert.ok(kept);
  assert.equal(new TextDecoder().decode(kept).includes('Location'), false);

  const again = await withWeb(() => upload(sent));
  assert.equal(again.result.picture.address, picture.address);
  assert.equal(again.asked(), 0, 'the second call fetches nothing');
  assert.equal(objects.size, 1);
});

test('only a public picture, and only by someone who can edit', async () => {
  for (const url of [
    'http://localhost/pic.png',
    'https://192.168.0.1/pic.png',
    'file:///etc/passwd',
  ])
    await fails({ site_id: MINE, url, request_key: 'k' }, 'invalid_arguments');
  await fails(
    {
      site_id: MINE,
      url: 'https://photos.levuche-test.com/page.html',
      request_key: 'k2',
    },
    'fetch_failed'
  );
  await fails(
    {
      site_id: MINE,
      url: 'https://photos.levuche-test.com/maya.png',
      request_key: 'not a key',
    },
    'invalid_arguments'
  );
  await fails(
    {
      site_id: VIEWING,
      url: 'https://photos.levuche-test.com/maya.png',
      request_key: 'k3',
    },
    'forbidden'
  );
  assert.deepEqual(uploadPicture.requiredScopes, ['sites:edit']);
});

test('a picture sent as its file is kept the same way, from base64', async () => {
  const data = Buffer.from(png()).toString('base64');
  const { result } = await withWeb(() =>
    upload({ site_id: MINE, data, request_key: 'file-1' })
  );
  assert.equal(result.picture.type, 'image/png');
  const id = result.picture.address.slice(fileUrl(appUrl, '').length);
  const kept = objects.get(`files/${id}`);
  assert.ok(kept);
  assert.equal(new TextDecoder().decode(kept).includes('Location'), false);

  const withStart = await withWeb(() =>
    upload({
      site_id: MINE,
      data: `data:image/png;base64,${data}`,
      request_key: 'file-2',
    })
  );
  assert.equal(withStart.result.picture.width, 20);

  await fails({ site_id: MINE, request_key: 'k4' }, 'invalid_arguments');
  await fails(
    {
      site_id: MINE,
      data,
      url: 'https://photos.levuche-test.com/maya.png',
      request_key: 'k5',
    },
    'invalid_arguments'
  );
  await fails(
    { site_id: MINE, data: 'not base64!', request_key: 'k6' },
    'invalid_arguments'
  );
  await fails(
    {
      site_id: MINE,
      data: Buffer.from('<html></html>').toString('base64'),
      request_key: 'k7',
    },
    'invalid_picture'
  );
});
