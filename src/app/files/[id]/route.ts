import { getCloudflareContext } from '@opennextjs/cloudflare';
import { fileKey, storedFile } from '@/lib/files';
import { database, fileBucket } from '@/lib/sites';

/**
 * How long each Cloudflare data centre keeps its own copy of a picture.
 * Browsers keep it a year, since a new picture gets a new address; the edge
 * copy is shorter so a picture removed from R2 (sweepFiles, a deleted site)
 * stops being served within a day.
 */
const EDGE_SECONDS = 86_400;

function pictureHeaders(
  type: string,
  size: string | null,
  edge: 'HIT' | 'MISS'
): HeadersInit {
  return {
    'Content-Type': type,
    ...(size ? { 'Content-Length': size } : {}),
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Content-Disposition': 'inline',
    // Shown on levuche.page, another site.
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    // Whether this data centre's copy answered. Worker responses carry no
    // cf-cache-status, so this is how a check can tell.
    'X-Edge-Cache': edge,
  };
}

/** This data centre's cache, where the Worker runtime has one. */
const edgeCache = () =>
  (globalThis as { caches?: { default?: Cache } }).caches?.default;

/**
 * An uploaded picture (#24), for creator pages on levuche.page and for the
 * editor's preview. Public, as the pages that show it are, and never
 * changing, since a new picture gets a new address. Each data centre keeps
 * a copy for a day, so a repeat view there skips D1 and R2.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const cache = edgeCache();
  // The address alone, so a query string can't make extra copies.
  const key = new Request(`${new URL(request.url).origin}/files/${id}`);
  const kept = await cache?.match(key);
  if (kept)
    return new Response(kept.body, {
      headers: pictureHeaders(
        kept.headers.get('Content-Type') ?? 'application/octet-stream',
        kept.headers.get('Content-Length'),
        'HIT'
      ),
    });

  const db = await database();
  // The nearest read replica first (D1 read replication, when it's on).
  // A picture uploaded a moment ago may not have reached the replica yet,
  // so a miss there asks the primary before answering 404.
  const file =
    (await storedFile(db.withSession('first-unconstrained'), id)) ??
    (await storedFile(db, id));
  const object = file ? await (await fileBucket()).get(fileKey(file.id)) : null;
  if (!file || !object)
    return new Response('Not found', {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    });

  const size = String(object.size);
  const response = new Response(object.body, {
    headers: pictureHeaders(file.type, size, 'MISS'),
  });
  if (cache) {
    const stored = new Response(response.clone().body, {
      headers: {
        'Content-Type': file.type,
        'Content-Length': size,
        'Cache-Control': `public, max-age=${EDGE_SECONDS}`,
      },
    });
    const { ctx } = await getCloudflareContext({ async: true });
    ctx.waitUntil(cache.put(key, stored));
  }
  return response;
}
