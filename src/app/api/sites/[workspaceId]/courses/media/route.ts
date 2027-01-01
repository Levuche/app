// Files in a page's lessons (docs/COURSES.md, "Files"). POST starts an
// upload: JSON { kind, fileName, bytes, seconds?, language? } answers the
// file and where the browser sends it, which is never here. GET answers how
// some are doing (?ids=a,b), or all of them, the newest first (?kind, ?before).
import type { NextRequest } from 'next/server';
import { mediaJson } from '@/lib/courses/media-answer';
import { mediaHere } from '@/lib/course-files-here';
import { refuse } from '@/lib/courses/media-view';
import { MEDIA_KINDS } from '@/lib/courses/words';
import { refuseCrossSiteFormPost } from '@/lib/same-origin';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ workspaceId: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  // Only the editor's own fetch: a form on another site can't send JSON.
  if (
    !request.headers.get('content-type')?.startsWith('application/json') ||
    refuseCrossSiteFormPost(request)
  )
    return mediaJson(refuse('not-allowed'));
  const here = await mediaHere((await params).workspaceId);
  if (!here.ok) return mediaJson(here);
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return mediaJson(refuse('bad-value'));
  return mediaJson(await here.media.start(body));
}

export async function GET(request: NextRequest, { params }: Params) {
  const here = await mediaHere((await params).workspaceId, { limited: false });
  if (!here.ok) return mediaJson(here);
  const query = request.nextUrl.searchParams;
  const ids = query.get('ids');
  const media = await here.media.list(
    ids !== null
      ? { ids: ids.split(',') }
      : {
          kind: MEDIA_KINDS.find((one) => one === query.get('kind')),
          before: query.get('before') ?? undefined,
        }
  );
  const answer = { ok: true as const, media };
  return mediaJson(answer);
}
