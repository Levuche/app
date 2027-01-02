// One file of a lesson (docs/COURSES.md, "Files"): POST once the browser has
// sent it, or to have a video's host asked again. PUT takes the bytes
// themselves, only where the Worker has no R2 keys to sign an address with:
// a computer or the browser tests.
import type { NextRequest } from 'next/server';
import { HERE_BYTES } from '@/lib/courses/course-media';
import { mediaJson } from '@/lib/courses/media-answer';
import { mediaHere } from '@/lib/course-files-here';
import { refuse } from '@/lib/courses/media-view';
import { readBodyUpTo } from '@/lib/read-body';
import { refuseCrossSiteFormPost } from '@/lib/same-origin';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ workspaceId: string; mediaId: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  if (refuseCrossSiteFormPost(request)) return mediaJson(refuse('not-allowed'));
  const { workspaceId, mediaId } = await params;
  const here = await mediaHere(workspaceId);
  return mediaJson(here.ok ? await here.media.finish(mediaId) : here);
}

export async function PUT(request: NextRequest, { params }: Params) {
  if (refuseCrossSiteFormPost(request)) return mediaJson(refuse('not-allowed'));
  const { workspaceId, mediaId } = await params;
  const here = await mediaHere(workspaceId);
  if (!here.ok) return mediaJson(here);
  const sent = await readBodyUpTo(request, HERE_BYTES);
  return mediaJson(
    sent ? await here.media.receive(mediaId, sent) : refuse('too-big')
  );
}
