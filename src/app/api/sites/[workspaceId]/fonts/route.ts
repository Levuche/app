// Keeps a font a creator uploads in the Design tab (C11): POST the file's
// bytes as application/octet-stream, with licence=1 (the creator ticked that
// they may use it on the web) in the address. Its name, weight and style are
// read from the file (app#1146); name, weight and italic in the address
// (?name=Inter&weight=variable&italic=1) change them. Answers { ok: face },
// the face to add to the design, with { found } (what the file says), or
// { error }. A route rather than a server
// action, so a file up to MAX_FONT_BYTES needn't pass through a form.
import { after, type NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/buildbase';
import { keepFont, sweepFiles, sweptIfFull } from '@/lib/files';
import { cleanFontName, fontFace } from '@/lib/font-faces';
import {
  CONTACT_URL,
  FONT_WEIGHTS,
  MAX_FONT_BYTES,
  MAX_SITE_FONT_FAMILIES,
  MAX_SITE_FONTS,
} from '@/lib/fonts';
import { megabytes, SITE_STORAGE_BYTES } from '@/lib/pictures';
import { readBodyUpTo } from '@/lib/read-body';
import { database, fileBucket, getSite, SITE_EDIT } from '@/lib/sites';

export const dynamic = 'force-dynamic';

const ERRORS = {
  'wrong-type':
    'That isn’t a font file we can use. Try the file you downloaded with your font.',
  broken:
    'This font file is damaged and can’t be read. Try another copy of it.',
  restricted:
    'This font’s maker doesn’t let it be used on web pages, so it can’t be added. Ask them for a web licence, or pick another font.',
  'too-big': `This font is too big. Use one under ${megabytes(MAX_FONT_BYTES)}, such as a web version of the same font.`,
  'too-many': `Your page has ${MAX_SITE_FONTS} font files. Remove fonts you don’t use and publish, then try again.`,
  'too-many-families': `Your page has ${MAX_SITE_FONT_FAMILIES} font families. Remove fonts you don’t use and publish, or ask us for more at ${CONTACT_URL}.`,
  full: `Your page’s ${megabytes(SITE_STORAGE_BYTES)} of pictures and fonts is full. Take out what you don’t use and publish, then try again.`,
} as const;

const answer = (body: object, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  // Only the editor's own fetch: a form on another site can't send this
  // type, and a browser names this site as the origin.
  const origin = request.headers.get('origin');
  if (
    request.headers.get('content-type') !== 'application/octet-stream' ||
    (origin !== null && URL.parse(origin)?.host !== request.nextUrl.host)
  )
    return answer({ error: 'This upload can’t be taken.' }, 403);
  const { workspaceId } = await params;
  const { site, can } = await getSite(workspaceId);
  if (!can(SITE_EDIT))
    return answer(
      { error: 'You can look at this page, but not change it.' },
      403
    );
  const query = request.nextUrl.searchParams;
  if (query.get('licence') !== '1')
    return answer(
      { error: 'Tick that you may use this font on a web page first.' },
      422
    );
  const named = query.get('name');
  if (named && !cleanFontName(named))
    return answer(
      {
        error:
          'Give the font a name of up to 40 letters, numbers, spaces or hyphens, or leave it empty to use the name in the file.',
      },
      422
    );
  const wanted = query.get('weight');
  const weight = FONT_WEIGHTS.find((one) => one.id === wanted);
  if (wanted && wanted !== 'file' && !weight)
    return answer({ error: 'Pick the font’s weight.' }, 422);
  // Read only up to the limit, with or without a Content-Length.
  const bytes = await readBodyUpTo(request, MAX_FONT_BYTES);
  if (!bytes) return answer({ error: ERRORS['too-big'] }, 413);
  const user = await requireUser();
  const db = await database();
  const bucket = await fileBucket();
  const kept = await sweptIfFull(db, bucket, site.id, () =>
    keepFont(db, bucket, {
      siteId: site.id,
      by: user.id,
      bytes,
      licenceBy: user.id,
    })
  );
  // A good moment to clear out what this site no longer uses.
  after(() => sweepFiles(db, bucket, site.id));
  if ('error' in kept) return answer({ error: ERRORS[kept.error] }, 422);
  const { info } = kept.font;
  const family = cleanFontName(named) ?? cleanFontName(info.family);
  if (!family)
    return answer(
      {
        error:
          'This font doesn’t give a name that can be used. Type one of up to 40 letters, numbers, spaces or hyphens.',
      },
      422
    );
  const italic = query.get('italic');
  return answer({
    ok: fontFace({
      id: kept.font.id,
      format: kept.font.format,
      family,
      weight: weight?.id ?? info.weight,
      italic: italic === null ? info.italic : italic === '1',
      public: bucket.publicFonts,
    }),
    found: {
      family: info.family,
      style: info.style,
      weight: info.weight,
      italic: info.italic,
      axes: info.axes,
      scripts: info.scripts,
    },
  });
}
