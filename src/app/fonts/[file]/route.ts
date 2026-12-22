import { copyFontToPublic, fontKey, storedFont } from '@/lib/files';
import { FONT_FILES, publicFontUrl, readFontFile } from '@/lib/fonts';
import { database, fontBuckets } from '@/lib/sites';

const notFound = () =>
  new Response('Not found', {
    status: 404,
    headers: { 'Cache-Control': 'no-store' },
  });

/**
 * A font a creator uploaded (C11), at the address every font kept before
 * app#1148 has in its page's design. Where the app has the bucket that
 * serves fonts.levuche.page, the font is put there the first time it's
 * asked for, and this answers with a permanent redirect to it, so live pages
 * keep their fonts and later visits load them without the app. Otherwise
 * the app serves it, public as the pages that use it are, and never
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
  const { files, fonts } = await fontBuckets();
  if (fonts && (await copyFontToPublic(files, fonts, font)))
    return new Response(null, {
      status: 301,
      headers: {
        Location: publicFontUrl(font.id, font.format),
        'Cache-Control': 'public, max-age=31536000, immutable',
        // The font itself loads in CORS mode, and so does this answer.
        'Access-Control-Allow-Origin': '*',
      },
    });
  const object = await files.get(fontKey(font.id));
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
