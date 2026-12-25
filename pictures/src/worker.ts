// The pictures Worker: creators' uploaded pictures and clips, at the app's
// own address (`<app>/files/<id>`), from the data centre nearest the
// visitor. The app itself runs next to its database, a world away from
// many visitors, and creator pages load their pictures from its address, so
// this Worker takes that one path first (routes in pictures/wrangler.jsonc;
// a route runs before the app's custom domain). It reads the nearest copy
// of the database, R2 and this data centre's cache, and writes nothing.
// docs/DEPLOY.md, "Pictures near the visitor".
import type { D1Database } from '@cloudflare/workers-types';
import type { FileBucket } from '../../src/lib/files.ts';
import { type Images, servePicture } from '../../src/lib/serve-picture.ts';

export interface Env {
  DB: D1Database;
  FILES: FileBucket;
  IMAGES?: Images;
}

/**
 * What the app adds to each of its answers (next.config.ts), as far as it
 * matters for a file: never read as another type, framed or searched.
 */
const APP_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
};

/**
 * Says this Worker answered and not the app, for the check after each
 * deploy (e2e/deployed/app.spec.ts).
 */
const SERVED_BY = 'levuche-pictures';

const plain = (
  text: string,
  status: number,
  headers: Record<string, string> = {}
) =>
  new Response(text, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });

/** The id in `/files/<id>`, or null for any other path. */
export function pictureId(pathname: string): string | null {
  return /^\/files\/([^/]+)\/?$/.exec(pathname)?.[1] ?? null;
}

async function answer(
  request: Request,
  env: Env,
  later: (work: Promise<unknown>) => void
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return plain('Method not allowed', 405, { Allow: 'GET, HEAD' });
  const id = pictureId(new URL(request.url).pathname);
  if (!id) return plain('Not found', 404);
  try {
    return await servePicture(request, id, {
      db: env.DB,
      bucket: env.FILES,
      images: env.IMAGES ?? null,
      cache: (globalThis as { caches?: { default?: Cache } }).caches?.default,
      later,
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'A picture could not be served',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return plain('This picture could not be loaded', 503);
  }
}

const worker = {
  async fetch(
    request: Request,
    env: Env,
    ctx: { waitUntil(work: Promise<unknown>): void }
  ): Promise<Response> {
    const made = await answer(request, env, (work) => ctx.waitUntil(work));
    const response = new Response(
      request.method === 'HEAD' ? null : made.body,
      made
    );
    for (const [name, value] of Object.entries(APP_HEADERS))
      response.headers.set(name, value);
    response.headers.set('X-Served-By', SERVED_BY);
    return response;
  },
};

export default worker;
