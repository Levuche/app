// Starts a font upload (app#1144): POST JSON { bytes, licence: true, name?,
// weight?, italic? } from the Design tab. Answers { id, url, finish }: PUT
// the file's bytes to url (exactly `bytes` of them), then POST to finish and
// GET it until its status is done or refused (font-uploads.ts). url is a
// presigned R2 address when the Worker has its S3 keys, and otherwise the
// app's own one-time address.
import { after, type NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/buildbase';
import { fontUploadKey, sweepFiles, sweptIfFull } from '@/lib/files';
import { FONT_START_WORDS } from '@/lib/font-upload-words';
import { FONT_UPLOAD_MINUTES, startFontUpload } from '@/lib/font-uploads';
import { FONT_WEIGHTS, type FontWeightId } from '@/lib/fonts';
import { presignR2Put, r2Signer } from '@/lib/r2-presign';
import { appUrl } from '@/lib/site';
import { database, fileBucket, getSite, SITE_EDIT } from '@/lib/sites';

export const dynamic = 'force-dynamic';

const answer = (body: object, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  // Only the editor's own fetch: a form on another site can't send JSON,
  // and a browser names this site as the origin.
  const origin = request.headers.get('origin');
  if (
    !request.headers.get('content-type')?.startsWith('application/json') ||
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
  const body = (await request.json().catch(() => null)) as {
    bytes?: unknown;
    licence?: unknown;
    name?: unknown;
    weight?: unknown;
    italic?: unknown;
  } | null;
  if (body?.licence !== true)
    return answer(
      { error: 'Tick that you may use this font on a web page first.' },
      422
    );
  const weight = FONT_WEIGHTS.find((one) => one.id === body.weight)?.id as
    FontWeightId | undefined;
  const user = await requireUser();
  const db = await database();
  const bucket = await fileBucket();
  const started = await sweptIfFull(db, bucket, site.id, () =>
    startFontUpload(db, {
      siteId: site.id,
      by: user.id,
      bytes: body.bytes,
      name: typeof body.name === 'string' ? body.name : undefined,
      weight,
      italic: typeof body.italic === 'boolean' ? body.italic : undefined,
    })
  );
  // A good moment to clear out what this site no longer uses.
  after(() => sweepFiles(db, bucket, site.id));
  if ('error' in started)
    return answer(
      { error: FONT_START_WORDS[started.error] },
      started.error === 'busy' ? 429 : 422
    );
  const signer = r2Signer();
  const url = signer
    ? await presignR2Put(
        signer,
        fontUploadKey(started.id),
        Number(body.bytes),
        FONT_UPLOAD_MINUTES * 60
      )
    : `${appUrl.replace(/\/$/, '')}/api/font-uploads/${started.token}`;
  return answer({
    id: started.id,
    url,
    finish: `/api/sites/${workspaceId}/fonts/uploads/${started.id}`,
  });
}
