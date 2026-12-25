// Answers `/files/<id>`: an uploaded picture (#24), or a clip for a video
// background (app#999). Two places call it: the pictures Worker
// (pictures/src/worker.ts), which answers every visitor from the data
// centre nearest them, and the app's own route (src/app/files/[id]) for
// local runs and pull request previews, where that Worker isn't. What each
// needs from Cloudflare is passed in, so both give the same answer.
import type { D1Database } from '@cloudflare/workers-types';
import { askedRange } from './byte-range.ts';
import { isClipType } from './clips.ts';
import { type FileBucket, fileKey, storedFile } from './files.ts';
import {
  askedWidth,
  copyType,
  isPictureWidth,
  WIDTH_PARAM,
} from './picture-sizes.ts';

/**
 * How long each Cloudflare data centre keeps its own copy of a picture.
 * Browsers keep it a year, since a new picture gets a new address; the edge
 * copy is shorter so a picture removed from R2 (sweepFiles, a deleted site)
 * stops being served within a day.
 */
const EDGE_SECONDS = 86_400;

/**
 * How long a browser keeps the original sent in place of a smaller copy
 * that couldn't be made (the month's free copies used up, say), so it asks
 * again later rather than keeping the large one for a year.
 */
const FALLBACK_SECONDS = 3_600;

/** The Images binding (IMAGES in each wrangler.jsonc), as far as it's used here. */
export interface Images {
  input(stream: ReadableStream): {
    transform(options: { width: number }): {
      output(options: { format: string; quality?: number }): Promise<{
        response(): Response;
      }>;
    };
  };
}

function pictureHeaders(
  type: string,
  size: string | null,
  edge: 'HIT' | 'MISS',
  extra: Record<string, string> = {}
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
    ...extra,
  };
}

/** What an answer needs from the Worker it runs in. */
export interface PictureSources {
  db: D1Database;
  bucket: FileBucket;
  /** Null where there is none (tests): the original is sent instead. */
  images: Images | null;
  /** This data centre's cache, where the runtime has one. */
  cache?: Cache;
  /** Work to finish after the answer is sent (the Worker's waitUntil). */
  later(work: Promise<unknown>): void;
}

/**
 * The picture made `width` px wide in `type`, as bytes, or null when it
 * can't be made: no binding here, the month's free copies used up (Images
 * error 9422), or anything else. The caller then sends the original.
 */
async function smallerCopy(
  images: Images | null,
  body: ReadableStream,
  width: number,
  type: string
): Promise<ArrayBuffer | null> {
  if (!images) return null;
  try {
    const made = await images
      .input(body)
      .transform({ width })
      .output({ format: type, quality: 82 });
    const response = made.response();
    if (!response.ok) return null;
    return await response.arrayBuffer();
  } catch (error) {
    console.error('A smaller picture copy was not made', error);
    return null;
  }
}

/**
 * An uploaded picture (#24), or a clip for a video background (app#999,
 * clipResponse), for creator pages on levuche.page and for the
 * editor's preview. Public, as the pages that show it are, and never
 * changing, since a new picture gets a new address. Each data centre keeps
 * a copy for a day, so a repeat view there skips D1 and R2.
 *
 * `?w=400` or `800` asks for a smaller copy, made with the Images
 * binding in AVIF or WebP when the browser takes them (picture-sizes.ts).
 * Any other value, or a width the picture isn't wider than, gets the
 * original, and so does a copy that can't be made.
 */
export async function servePicture(
  request: Request,
  id: string,
  { db, bucket, images, cache, later }: PictureSources
): Promise<Response> {
  const url = new URL(request.url);
  // Only one of PICTURE_WIDTHS is a copy; any other query string is the
  // original, from the same cached copy, so it can't make extra copies.
  const wanted = Number(url.searchParams.get(WIDTH_PARAM));
  const asked = isPictureWidth(wanted) ? wanted : null;
  const accept = request.headers.get('Accept');
  // A copy is kept per width and per format the browser takes (AVIF,
  // WebP or neither), since browsers that take different formats get
  // different bytes at the same address.
  const takes = copyType(accept, 'image/jpeg').slice('image/'.length);
  const key = new Request(
    asked === null
      ? `${url.origin}/files/${id}`
      : `${url.origin}/files/${id}?${WIDTH_PARAM}=${asked}&takes=${takes}`
  );
  const vary: Record<string, string> = asked === null ? {} : { Vary: 'Accept' };
  const kept = await cache?.match(key);
  if (kept)
    return new Response(kept.body, {
      headers: pictureHeaders(
        kept.headers.get('Content-Type') ?? 'application/octet-stream',
        kept.headers.get('Content-Length'),
        'HIT',
        vary
      ),
    });

  // The nearest read replica first (D1 read replication, when it's on).
  // A picture uploaded a moment ago may not have reached the replica yet,
  // so a miss there asks the primary before answering 404.
  const file =
    (await storedFile(db.withSession('first-unconstrained'), id)) ??
    (await storedFile(db, id));
  if (file && isClipType(file.type)) return clipResponse(request, bucket, file);
  const object = file ? await bucket.get(fileKey(file.id)) : null;
  if (!file || !object) return notFound();

  const keep = (body: BodyInit, type: string, size: string) => {
    if (cache)
      later(
        cache.put(
          key,
          new Response(body, {
            headers: {
              'Content-Type': type,
              'Content-Length': size,
              'Cache-Control': `public, max-age=${EDGE_SECONDS}`,
            },
          })
        )
      );
  };

  const width = askedWidth(asked === null ? null : String(asked), file.width);
  if (width !== null) {
    const type = copyType(accept, file.type);
    const bytes = await smallerCopy(images, object.body, width, type);
    if (bytes) {
      const size = String(bytes.byteLength);
      keep(bytes.slice(0), type, size);
      return new Response(bytes, {
        headers: pictureHeaders(type, size, 'MISS', vary),
      });
    }
    // The original instead, read again, since the attempt used its body,
    // and not kept, so a later view tries the copy again.
    const again = await bucket.get(fileKey(file.id));
    if (!again) return notFound();
    return new Response(again.body, {
      headers: pictureHeaders(file.type, String(again.size), 'MISS', {
        ...vary,
        'Cache-Control': `public, max-age=${FALLBACK_SECONDS}`,
        'X-Picture-Copy': 'original',
      }),
    });
  }

  // The original: asked for, or asked for at a width it isn't wider than.
  const size = String(object.size);
  const response = new Response(object.body, {
    headers: pictureHeaders(file.type, size, 'MISS', vary),
  });
  keep(response.clone().body!, file.type, size);
  return response;
}

/**
 * A clip for a video background (app#999), whole or the range of bytes a
 * browser asks for: Safari plays a video only from a server that answers
 * ranges. Read from R2 each time, not this data centre's cache, which
 * keeps whole responses only.
 */
async function clipResponse(
  request: Request,
  bucket: FileBucket,
  file: { id: string; type: string; bytes: number }
) {
  const range = askedRange(request.headers.get('Range'), file.bytes);
  const headers = (size: number, extra: Record<string, string> = {}) =>
    pictureHeaders(file.type, String(size), 'MISS', {
      'Accept-Ranges': 'bytes',
      ...extra,
    });
  if (range === 'unsatisfiable')
    return new Response(null, {
      status: 416,
      headers: {
        'Content-Range': `bytes */${file.bytes}`,
        'Cache-Control': 'no-store',
      },
    });
  const object = await bucket.get(
    fileKey(file.id),
    range ? { range } : undefined
  );
  if (!object) return notFound();
  if (!range)
    return new Response(object.body, { headers: headers(object.size) });
  const last = range.offset + range.length - 1;
  return new Response(object.body, {
    status: 206,
    headers: headers(range.length, {
      'Content-Range': `bytes ${range.offset}-${last}/${object.size}`,
    }),
  });
}

const notFound = () =>
  new Response('Not found', {
    status: 404,
    headers: { 'Cache-Control': 'no-store' },
  });
