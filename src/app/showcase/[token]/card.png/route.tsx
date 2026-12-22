import { getCloudflareContext } from '@opennextjs/cloudflare';
import { ImageResponse } from 'next/og';
import { SharePicture } from '@/components/share-picture';
import { fileKey } from '@/lib/files';
import { SHARE_PICTURE } from '@/lib/sharing';
import { isShowcaseLinkToken, SHOWCASE_WORDS } from '@/lib/showcase';
import {
  cardPhoto,
  MAX_CARD_PHOTO_BYTES,
  showcasePreview,
} from '@/lib/showcase-card';
import { showcaseByToken } from '@/lib/showcase-store';
import { appUrl } from '@/lib/site';
import { database, fileBucket } from '@/lib/sites';

// Read on every visit, as the link itself: it stops with the link.
export const dynamic = 'force-dynamic';

/** The Images binding (IMAGES in wrangler.jsonc), as far as it's used here. */
interface Images {
  input(stream: ReadableStream): {
    transform(options: { width: number }): {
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

/**
 * The picture of a showcase link's card in a chat (22 Dec 2026), drawn
 * from the creator's photo, the name on their page and its tagline, in the
 * page's colours, with "A page made for @handle" (showcase-card.ts). It
 * opens with the link's code alone, as the link does, and stops with it.
 * An example (a permanent showcase) has Levuche's own card, so nothing is
 * drawn for one here. Where the picture can't be drawn, the creator's
 * photo stands in, or Levuche's card.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  if (!isShowcaseLinkToken(token)) return notFound();
  const db = await database();
  const found = await showcaseByToken(db, token);
  if (!found || found.permanent) return notFound();
  const preview = await showcasePreview(found, token);
  if (!preview) return notFound();

  const { env } = await getCloudflareContext({ async: true });
  const images = (env as unknown as { IMAGES?: Images }).IMAGES ?? null;
  const bucket = await fileBucket();
  const photo = await cardPhoto(preview.card.photo, {
    appUrl,
    async stored(id) {
      const kept = await bucket.get(fileKey(id));
      return kept ? readUpTo(kept.body, MAX_CARD_PHOTO_BYTES) : null;
    },
    async fetch(src) {
      const response = await fetch(src, {
        signal: AbortSignal.timeout(4000),
      });
      return response.ok ? readUpTo(response.body, MAX_CARD_PHOTO_BYTES) : null;
    },
    async toJpeg(bytes) {
      if (!images) return null;
      const made = await images
        .input(new Blob([bytes]).stream())
        .transform({ width: 640 })
        .output({ format: 'image/jpeg', quality: 85 });
      const response = made.response();
      return response.ok ? response.arrayBuffer() : null;
    },
  });

  try {
    const drawn = new ImageResponse(
      <SharePicture card={preview.card} photo={photo} />,
      SHARE_PICTURE
    );
    // The drawing happens as the body is read, so a failure shows here.
    const bytes = await drawn.arrayBuffer();
    if (!drawn.ok || bytes.byteLength === 0) throw new Error('Not drawn');
    return new Response(bytes, {
      headers: {
        'Content-Type': 'image/png',
        'Content-Length': String(bytes.byteLength),
      },
    });
  } catch (error) {
    console.error('A showcase card picture was not drawn', error);
    const instead = preview.card.photo ?? SHOWCASE_WORDS.card.picture;
    return new Response(null, { status: 302, headers: { Location: instead } });
  }
}
