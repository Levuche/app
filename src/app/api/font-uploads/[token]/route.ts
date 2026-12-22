import { FONT_REFUSED_WORDS } from '@/lib/font-upload-words';
import { finishFontUpload, receiveFontUpload } from '@/lib/font-uploads';
import { MAX_FONT_UPLOAD_BYTES } from '@/lib/fonts';
import { readBodyUpTo } from '@/lib/read-body';
import { database, fileBucket, fontQueue } from '@/lib/sites';

const answer = (body: object, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Where a font is sent when the Worker has no R2 keys to presign with
 * (app#1144): the address the uploads route gave, for ten minutes and once.
 * The address is the permission. Once kept, the file is checked as after a
 * presigned upload, and this answers how it went, as the upload's own
 * route does.
 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  // Read only up to the limit, with or without a Content-Length.
  const sent = await readBodyUpTo(request, MAX_FONT_UPLOAD_BYTES);
  if (!sent) return answer({ error: FONT_REFUSED_WORDS['too-big'] }, 413);
  const db = await database();
  const bucket = await fileBucket();
  const received = await receiveFontUpload(db, bucket, token, sent);
  if ('error' in received)
    return answer(
      { error: FONT_REFUSED_WORDS[received.error] },
      received.error === 'expired' ? 410 : 422
    );
  const status = await finishFontUpload(
    db,
    bucket,
    received,
    await fontQueue()
  );
  if (status?.status === 'refused')
    return answer({ ...status, error: FONT_REFUSED_WORDS[status.reason] });
  return answer(status ?? {});
}
