import { getCloudflareContext } from '@opennextjs/cloudflare';
import { ImageResponse } from 'next/og';
import { ShowcaseCardPicture } from '@/components/showcase-card-picture';
import { fileKey } from '@/lib/files';
import { SHARE_PICTURE } from '@/lib/sharing';
import { isShowcaseLinkToken, SHOWCASE_WORDS } from '@/lib/showcase';
import {
  cardPhoto,
  MAX_CARD_PHOTO_BYTES,
  ownPicture,
  showcasePreview,
  type PhotoSources,
} from '@/lib/showcase-card';
import { shownOnLink } from '../../showcase-view';
import { showcaseByToken } from '@/lib/showcase-store';
import { appUrl } from '@/lib/site';
import { database, fileBucket } from '@/lib/sites';

// Read on every visit, as the link itself: it stops with the link.
export const dynamic = 'force-dynamic';

/** The Images binding (IMAGES in wrangler.jsonc), as far as it's used here. */
interface Images {
  input(stream: ReadableStream): {
    transform(options: { width: number; height?: number; fit?: string }): {
      output(options: { format: string; quality?: number }): Promise<{
        response(): Response;
      }>;
    };
  };
}

const notFound = () =>
  new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });

/** A stream's bytes, or null past `max`. */
async function readUpTo(
  body: ReadableStream<Uint8Array> | null,
  max: number
): Promise<ArrayBuffer | null> {
  if (!body) return null;
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.byteLength;
  }
  return all.buffer;
}

/** This data centre's cache, where the Worker runtime has one. */
const edgeCache = () =>
  (globalThis as { caches?: { default?: Cache } }).caches?.default;

/** How long a data centre keeps a drawn card: its address changes with it. */
const EDGE_SECONDS = 86_400;

/**
 * The picture of a showcase link's card in a chat (22 Dec 2026,
 * showcase-card.ts): the page's own sharing picture where it has one (C17),
 * else a phone showing the page beside "Made for @handle", drawn from the
 * page itself (ShowcaseCardPicture). It opens with the link's code alone,
 * as the link does, and stops with it. An example (a permanent showcase)
 * has Levuche's own card, so nothing is drawn for one here. Each data
 * centre keeps a drawn card for a day under its versioned address, so a
 * chat app asking again doesn't draw it again. Where the picture can't be
 * drawn, the creator's photo stands in, or Levuche's card.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  if (!isShowcaseLinkToken(token)) return notFound();
  const db = await database();
  const found = await showcaseByToken(db, token);
  if (!found || found.permanent) return notFound();
  const preview = await showcasePreview(found, token, shownOnLink);
  if (!preview) return notFound();

  const key = new Request(new URL(preview.picturePath, request.url));
  const cache = edgeCache();
  const kept = await cache?.match(key);
  if (kept)
    return new Response(kept.body, {
      headers: {
        'Content-Type': kept.headers.get('Content-Type') ?? 'image/png',
      },
    });
  const send = (bytes: ArrayBuffer, type: string) => {
    const keep = cache?.put(
      key,
      new Response(bytes.slice(0), {
        headers: {
          'Content-Type': type,
          'Cache-Control': `public, max-age=${EDGE_SECONDS}`,
        },
      })
    );
    void keep?.catch(() => undefined);
    return new Response(bytes, {
      headers: {
        'Content-Type': type,
        'Content-Length': String(bytes.byteLength),
      },
    });
  };

  const { env } = await getCloudflareContext({ async: true });
  const images = (env as unknown as { IMAGES?: Images }).IMAGES ?? null;
  const bucket = await fileBucket();
  const from: PhotoSources = {
    appUrl,
    async stored(id) {
      const file = await bucket.get(fileKey(id));
      return file ? readUpTo(file.body, MAX_CARD_PHOTO_BYTES) : null;
    },
    async fetch(src) {
      const response = await fetch(src, {
        signal: AbortSignal.timeout(4000),
      });
      return response.ok ? readUpTo(response.body, MAX_CARD_PHOTO_BYTES) : null;
    },
    async toJpeg(bytes, { width, height }) {
      if (!images) return null;
      const made = await images
        .input(new Blob([bytes]).stream())
        .transform(height ? { width, height, fit: 'cover' } : { width })
        .output({ format: 'image/jpeg', quality: 85 });
      const response = made.response();
      return response.ok ? response.arrayBuffer() : null;
    },
  };

  // The page's own sharing picture, set by the team or the creator.
  if (preview.own) {
    const own = await ownPicture(preview.own, from);
    if (own) return send(own.bytes, own.type);
  }

  const [photo, ...pictures] = await Promise.all([
    cardPhoto(preview.card.photo, from, 200),
    ...preview.card.pictures.map((one) => cardPhoto(one.src, from, 300)),
  ]);
  try {
    const drawn = new ImageResponse(
      <ShowcaseCardPicture
        card={preview.card}
        photo={photo}
        pictures={pictures}
      />,
      SHARE_PICTURE
    );
    // The drawing happens as the body is read, so a failure shows here.
    const bytes = await drawn.arrayBuffer();
    if (!drawn.ok || bytes.byteLength === 0) throw new Error('Not drawn');
    return send(bytes, 'image/png');
  } catch (error) {
    console.error('A showcase card picture was not drawn', error);
    const instead = preview.card.photo ?? SHOWCASE_WORDS.card.picture;
    return new Response(null, { status: 302, headers: { Location: instead } });
  }
}
