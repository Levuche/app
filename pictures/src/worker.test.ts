// The pictures Worker (docs/DEPLOY.md, "Pictures near the visitor"), and with
// it src/lib/serve-picture.ts, which the app's own route shares: a stand-in
// database, bucket, Images binding and cache. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { unstable_readConfig } from 'wrangler';
import type { FileBucket } from '../../src/lib/files.ts';
import type { Images } from '../../src/lib/serve-picture.ts';
import worker, { type Env, pictureId } from './worker.ts';

const APP = 'https://app.levuche.com';
const PICTURE = '0b6e2f5c-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const CLIP = '7c8d9e0f-2b3c-4d5e-9f0a-1b2c3d4e5f60';
const NEW = '11111111-2222-4333-8444-555555555555';
const GONE = '99999999-2222-4333-8444-555555555555';

const ROWS: Record<string, { type: string; width: number; bytes: string }> = {
  [PICTURE]: { type: 'image/png', width: 2000, bytes: 'the whole picture' },
  [CLIP]: { type: 'video/mp4', width: 640, bytes: '0123456789' },
  // Uploaded a moment ago: only the primary has its row.
  [NEW]: { type: 'image/webp', width: 300, bytes: 'new' },
};

/** One Worker's world, counting what it reads. */
function world({ images = true }: { images?: boolean } = {}) {
  const asked = { copy: 0, primary: 0, bucket: 0, made: [] as string[] };
  const reader = (which: 'copy' | 'primary') => ({
    prepare: () => ({
      bind: (id: string) => ({
        first: async () => {
          asked[which] += 1;
          const row = ROWS[id];
          if (!row || (which === 'copy' && id === NEW)) return null;
          return {
            id,
            type: row.type,
            width: row.width,
            bytes: row.bytes.length,
          };
        },
      }),
    }),
  });
  const DB = {
    ...reader('primary'),
    withSession: () => reader('copy'),
  } as unknown as D1Database;
  const FILES = {
    async get(
      key: string,
      options?: { range?: { offset: number; length: number } }
    ) {
      asked.bucket += 1;
      const row = ROWS[key.replace('files/', '')];
      if (!row) return null;
      const { offset, length } = options?.range ?? {
        offset: 0,
        length: row.bytes.length,
      };
      return {
        body: new Response(row.bytes.slice(offset, offset + length)).body!,
        size: row.bytes.length,
      };
    },
  } as unknown as FileBucket;
  const IMAGES: Images = {
    input: () => ({
      transform: ({ width }) => ({
        async output({ format }) {
          asked.made.push(`${width} ${format}`);
          return { response: () => new Response(`${width} ${format}`) };
        },
      }),
    }),
  };
  const kept = new Map<string, Response>();
  (globalThis as { caches?: unknown }).caches = {
    default: {
      match: async (key: Request) => kept.get(key.url)?.clone(),
      put: async (key: Request, response: Response) => {
        kept.set(key.url, response);
      },
    },
  };
  const env: Env = { DB, FILES, ...(images ? { IMAGES } : {}) };
  const get = async (path: string, init?: RequestInit) => {
    const work: Promise<unknown>[] = [];
    const response = await worker.fetch(
      new Request(`${APP}${path}`, init),
      env,
      {
        waitUntil: (one) => work.push(one),
      }
    );
    await Promise.all(work);
    return response;
  };
  return { asked, env, get, kept };
}

afterEach(() => {
  delete (globalThis as { caches?: unknown }).caches;
});

test('a picture is read once, then answered by this data centre', async () => {
  const { asked, get } = world();
  const first = await get(`/files/${PICTURE}`);
  assert.equal(first.status, 200);
  assert.equal(await first.text(), 'the whole picture');
  assert.equal(first.headers.get('X-Edge-Cache'), 'MISS');

  const again = await get(`/files/${PICTURE}?anything=else`);
  assert.equal(await again.text(), 'the whole picture');
  assert.equal(again.headers.get('X-Edge-Cache'), 'HIT');
  // The nearby copy of the database only, and one read of the bucket.
  assert.deepEqual(asked, { copy: 1, primary: 0, bucket: 1, made: [] });

  // The same headers from the bucket and from the cache.
  for (const { headers } of [first, again]) {
    assert.equal(headers.get('Content-Type'), 'image/png');
    assert.equal(headers.get('Content-Length'), '17');
    assert.match(headers.get('Cache-Control')!, /max-age=31536000, immutable/);
    assert.equal(
      headers.get('Content-Security-Policy'),
      "default-src 'none'; sandbox"
    );
    assert.equal(headers.get('Cross-Origin-Resource-Policy'), 'cross-origin');
    assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
  }
});

test('a smaller copy is made once for each width and kind of browser', async () => {
  const { asked, get } = world();
  const avif = { headers: { Accept: 'image/avif,image/webp,*/*' } };
  const webp = { headers: { Accept: 'image/webp,*/*' } };
  const first = await get(`/files/${PICTURE}?w=400`, avif);
  assert.equal(first.headers.get('Content-Type'), 'image/avif');
  assert.equal(first.headers.get('Vary'), 'Accept');
  assert.equal(await first.text(), '400 image/avif');
  const again = await get(`/files/${PICTURE}?w=400`, avif);
  assert.equal(again.headers.get('X-Edge-Cache'), 'HIT');
  assert.equal(await again.text(), '400 image/avif');
  await get(`/files/${PICTURE}?w=400`, webp);
  await get(`/files/${PICTURE}?w=800`, avif);
  assert.deepEqual(asked.made, [
    '400 image/avif',
    '400 image/webp',
    '800 image/avif',
  ]);
});

test('a copy that can’t be made is the original, asked for again later', async () => {
  const { get, kept } = world({ images: false });
  const response = await get(`/files/${PICTURE}?w=400`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'the whole picture');
  assert.equal(response.headers.get('X-Picture-Copy'), 'original');
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=3600');
  assert.equal(kept.size, 0);
});

test('a picture uploaded a moment ago is found on the primary', async () => {
  const { asked, get } = world();
  const response = await get(`/files/${NEW}`);
  assert.equal(await response.text(), 'new');
  assert.equal(asked.primary, 1);
});

test('a clip plays from the middle, and is never kept', async () => {
  const { get, kept } = world();
  const part = await get(`/files/${CLIP}`, {
    headers: { Range: 'bytes=2-5' },
  });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('Content-Range'), 'bytes 2-5/10');
  assert.equal(part.headers.get('Content-Length'), '4');
  assert.equal(await part.text(), '2345');
  const whole = await get(`/files/${CLIP}`);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(await whole.text(), '0123456789');
  const past = await get(`/files/${CLIP}`, {
    headers: { Range: 'bytes=50-' },
  });
  assert.equal(past.status, 416);
  assert.equal(kept.size, 0);
});

test('anything else is refused, and never kept', async () => {
  const { asked, get, kept } = world();
  for (const path of [
    `/files/${GONE}`,
    '/files/',
    '/files/not-an-id',
    `/files/${PICTURE}/more`,
  ]) {
    const response = await get(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  }
  assert.equal(asked.bucket, 0);
  const post = await get(`/files/${PICTURE}`, { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('Allow'), 'GET, HEAD');
  assert.equal(kept.size, 0);
});

test('HEAD answers with the headers alone', async () => {
  const { get } = world();
  const response = await get(`/files/${PICTURE}`, { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'image/png');
  assert.equal(response.body, null);
});

test('a database that can’t be read is a 503, not kept', async (t) => {
  t.mock.method(console, 'error', () => undefined);
  const { env, get } = world();
  env.DB = {
    withSession() {
      throw new Error('D1 is away');
    },
  } as unknown as D1Database;
  const response = await get(`/files/${PICTURE}`);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('only /files/<id> names a picture', () => {
  assert.equal(pictureId(`/files/${PICTURE}`), PICTURE);
  assert.equal(pictureId('/files/'), null);
  assert.equal(pictureId('/files/a/b'), null);
  assert.equal(pictureId('/api/files/a'), null);
});

// The two config files name the same things apart, so a change to one that
// forgets the other would show creators' pictures as missing.
for (const env of [undefined, 'dev'])
  test(`${env ?? 'production'}: the app's own database, bucket and address, and no placement`, () => {
    const root = new URL('../../', import.meta.url).pathname;
    const app = unstable_readConfig({ config: `${root}wrangler.jsonc`, env });
    const own = unstable_readConfig({
      config: `${root}pictures/wrangler.jsonc`,
      env,
    });
    const named = <T extends { binding: string }>(list: T[], name: string) =>
      list.find((one) => one.binding === name);
    assert.equal(
      named(own.d1_databases, 'DB')?.database_id,
      named(app.d1_databases, 'DB')?.database_id
    );
    assert.equal(
      named(own.r2_buckets, 'FILES')?.bucket_name,
      named(app.r2_buckets, 'FILES')?.bucket_name
    );
    assert.equal(own.images?.binding, 'IMAGES');
    const host = (app.routes![0] as { pattern: string }).pattern;
    assert.deepEqual(own.routes, [
      { pattern: `${host}/files/*`, zone_name: 'levuche.com' },
    ]);
    // The app beside its database, its pictures near the visitor: one must
    // never go out without the other (docs/DEPLOY.md, "Where the app runs").
    assert.deepEqual(app.placement, { region: 'aws:us-east-1' });
    assert.equal(own.placement, undefined);
  });

test('the deploy puts it out before the app, on dev and on production', () => {
  const deploy = readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  );
  const at = (line: string) => {
    const found = deploy.indexOf(`${line}\n`);
    assert.notEqual(found, -1, line);
    return found;
  };
  assert.ok(
    at('run: npm run pictures:deploy:dev') <
      at('npx opennextjs-cloudflare deploy --env dev')
  );
  assert.ok(
    at('run: npm run pictures:deploy') < at('npx opennextjs-cloudflare deploy')
  );
});
