// Keeps a font a creator uploads in the Design tab (C11): POST the file's
// bytes as application/octet-stream, with its name, weight and style in the
// address (?name=Inter&weight=variable&italic=1). Answers { ok: face }, the
// face to add to the design, or { error }. A route rather than a server
// action, so a file up to MAX_FONT_BYTES needn't pass through a form.
import { type NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/buildbase';
import { keepFont, sweepFiles } from '@/lib/files';
import { cleanFontName, fontFace } from '@/lib/font-faces';
import { FONT_WEIGHTS, MAX_FONT_BYTES, MAX_SITE_FONTS } from '@/lib/fonts';
import { megabytes, SITE_STORAGE_BYTES } from '@/lib/pictures';
import { readBodyUpTo } from '@/lib/read-body';
import { database, fileBucket, getSite, SITE_EDIT } from '@/lib/sites';

export const dynamic = 'force-dynamic';

const ERRORS = {
  'wrong-type':
    'This file isn’t a font that can be used. Use a WOFF2, WOFF, TTF or OTF file.',
  'too-big': `This font is too big. Use one under ${megabytes(MAX_FONT_BYTES)}, such as a WOFF2 file.`,
  'too-many': `Your page has ${MAX_SITE_FONTS} font files. Remove fonts you don’t use and publish, then try again.`,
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
  const family = cleanFontName(query.get('name'));
  if (!family)
    return answer(
      {
        error:
          'Give the font a name of up to 40 letters, numbers, spaces or hyphens.',
      },
      422
    );
  const weight = FONT_WEIGHTS.find((one) => one.id === query.get('weight'));
  if (!weight) return answer({ error: 'Pick the font’s weight.' }, 422);
  // Read only up to the limit, with or without a Content-Length.
  const bytes = await readBodyUpTo(request, MAX_FONT_BYTES);
  if (!bytes) return answer({ error: ERRORS['too-big'] }, 413);
  const user = await requireUser();
  const db = await database();
  const bucket = await fileBucket();
  // A good moment to clear out what this site no longer uses.
  await sweepFiles(db, bucket, site.id);
  const kept = await keepFont(db, bucket, {
    siteId: site.id,
    by: user.id,
    bytes,
  });
  if ('error' in kept) return answer({ error: ERRORS[kept.error] }, 422);
  return answer({
    ok: fontFace({
      id: kept.font.id,
      format: kept.font.format,
      family,
      weight: weight.id,
      italic: query.get('italic') === '1',
    }),
  });
}
