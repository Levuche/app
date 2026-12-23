import { after } from 'next/server';
import { MAX_CLIP_BYTES, MAX_CLIP_SECONDS } from '@/lib/clips';
import {
  finishUpload,
  fileUrl,
  MAX_UPLOAD_BYTES,
  sweepFiles,
} from '@/lib/files';
import { megabytes } from '@/lib/pictures';
import { readBodyUpTo } from '@/lib/read-body';
import { appUrl } from '@/lib/site';
import { database, fileBucket } from '@/lib/sites';

/** What each refusal says to the creator. */
const ERRORS = {
  expired: 'This upload took too long. Try again.',
  'wrong-type':
    'This picture’s type can’t be used. Use a JPEG, PNG or WebP picture.',
  'too-big': 'This picture is too big to upload.',
  'too-large':
    'This picture is too large. Use one under 4096 pixels on each side.',
  broken: 'This picture couldn’t be read. Try saving it again, then upload it.',
  full: 'Your page’s room for pictures is full. Take out pictures you don’t use, publish, then try again.',
} as const;

/** What each refusal says about a clip for a video background (app#999). */
const CLIP_ERRORS: Record<keyof typeof ERRORS | 'too-long', string> = {
  expired: ERRORS.expired,
  'wrong-type': 'This clip’s type can’t be used. Use an MP4 or WebM video.',
  'too-big': `This clip is too big. Use one under ${megabytes(MAX_CLIP_BYTES)}.`,
  'too-large':
    'This clip is too large. Use one under 4096 pixels on each side.',
  'too-long': `This clip is too long. Use one of up to ${MAX_CLIP_SECONDS} seconds.`,
  broken:
    'This clip’s length couldn’t be read. Save or export it again as MP4, then upload it.',
  full: 'Your page’s room for pictures and clips is full. Take out ones you don’t use, publish, then try again.',
};

const answer = (body: object, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Where the editor sends a picture (#24) or a clip (app#999): the address startPictureUpload
 * gave it, for ten minutes and once. The address is the permission, so the
 * picture goes straight from the browser to the bucket.
 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  // Read only up to the limit, with or without a Content-Length.
  const sent = await readBodyUpTo(request, MAX_UPLOAD_BYTES);
  if (!sent) return answer({ error: ERRORS['too-big'] }, 413);
  const db = await database();
  const bucket = await fileBucket();
  const result = await finishUpload(db, bucket, token, sent);
  if ('error' in result)
    return answer(
      {
        error: result.clip
          ? CLIP_ERRORS[result.error]
          : result.error === 'too-long'
            ? ERRORS.broken
            : ERRORS[result.error],
      },
      result.error === 'expired' ? 410 : 422
    );
  // A good moment to clear out what this site no longer uses, once the
  // creator has their picture.
  after(() => sweepFiles(db, bucket, result.file.siteId));
  return answer({
    url: fileUrl(appUrl, result.file.id),
  });
}
