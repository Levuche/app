import { fontKey, storedFont } from '@/lib/files';
import { FONT_FILES, readFontFile } from '@/lib/fonts';
import { database, fileBucket } from '@/lib/sites';

const notFound = () =>
  new Response('Not found', {
    status: 404,
    headers: { 'Cache-Control': 'no-store' },
  });

/**
 * A font a creator uploaded (C11), for creator pages on levuche.page and the
 * editor's preview. Public, as the pages that use it are, and never
 * changing, since a new file gets a new address. Served only as the kind of
 * font file its bytes were read as when it was kept.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> }
) {
  const name = readFontFile((await params).file);
  if (!name) return notFound();
  const font = await storedFont(await database(), name.id);
  if (!font || font.format !== name.format) return notFound();
  const object = await (await fileBucket()).get(fontKey(font.id));
  if (!object) return notFound();
  return new Response(object.body, {
    headers: {
      'Content-Type': FONT_FILES[font.format].type,
      'Content-Length': String(object.size),
      'Cache-Control': 'public, max-age=31536000, immutable',
      // Fonts load in CORS mode: levuche.page is another site.
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
