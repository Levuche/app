// One font upload (app#1144): POST once its file is sent, to start checking
// it, and GET to see how it's going. Both answer { status } as
// font-uploads.ts's FontUploadStatus, with the face to add to the design
// once it's done, or { status: 'refused', error } with what to tell the
// creator.
import { type NextRequest, NextResponse } from 'next/server';
import { FONT_REFUSED_WORDS } from '@/lib/font-upload-words';
import {
  finishFontUpload,
  type FontUploadStatus,
  fontUploadStatus,
} from '@/lib/font-uploads';
import {
  database,
  fileBucket,
  fontQueue,
  getSite,
  SITE_EDIT,
} from '@/lib/sites';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ workspaceId: string; uploadId: string }> };

const answer = (body: object, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });

/** The status as the editor reads it: a refusal comes with its words. */
const told = (status: FontUploadStatus | null) =>
  status === null
    ? answer({ error: 'This upload wasn’t found. Try again.' }, 404)
    : status.status === 'refused'
      ? answer({ ...status, error: FONT_REFUSED_WORDS[status.reason] })
      : answer(status);

async function editable(workspaceId: string) {
  const { site, can } = await getSite(workspaceId);
  return can(SITE_EDIT) ? site : null;
}

const notYours = () =>
  answer({ error: 'You can look at this page, but not change it.' }, 403);

export async function POST(request: NextRequest, { params }: Params) {
  const origin = request.headers.get('origin');
  if (origin !== null && URL.parse(origin)?.host !== request.nextUrl.host)
    return answer({ error: 'This upload can’t be taken.' }, 403);
  const { workspaceId, uploadId } = await params;
  const site = await editable(workspaceId);
  if (!site) return notYours();
  return told(
    await finishFontUpload(
      await database(),
      await fileBucket(),
      { siteId: site.id, id: uploadId },
      await fontQueue()
    )
  );
}

export async function GET(_request: NextRequest, { params }: Params) {
  const { workspaceId, uploadId } = await params;
  const site = await editable(workspaceId);
  if (!site) return notYours();
  return told(await fontUploadStatus(await database(), site.id, uploadId));
}
