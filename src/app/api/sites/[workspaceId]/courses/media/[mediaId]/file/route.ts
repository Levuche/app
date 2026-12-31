// Opens a lesson's file for the page's own team: goes to a short signed link
// to the private bucket (?download=1 to save it). Learners get theirs from
// their lesson's page, which asks who they are.
import type { NextRequest } from 'next/server';
import { answerOf, fileLink } from '@/lib/courses/file-links';
import { mediaJson } from '@/lib/courses/media-answer';
import { courseFilesEnv, mediaHere } from '@/lib/course-files-here';
import { courseFileKey, mediaReady } from '@/lib/courses/media-store';
import { refuse } from '@/lib/courses/media-view';
import { r2Signer } from '@/lib/r2-presign';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string; mediaId: string }> }
) {
  const { workspaceId, mediaId } = await params;
  const here = await mediaHere(workspaceId, { limited: false });
  if (!here.ok) return mediaJson(here);
  const media = await here.media.file(mediaId);
  if (!media || media.store !== 'r2') return mediaJson(refuse('gone'));
  if (!mediaReady(media)) return mediaJson(refuse('not-ready'));
  const save = request.nextUrl.searchParams.get('download') === '1';
  const signer = r2Signer();
  const link = signer && (await fileLink(signer, media, { save }));
  const kept = { 'Cache-Control': 'private, no-store' };
  if (link)
    return new Response(null, {
      status: 302,
      headers: { ...kept, Location: link },
    });
  // A computer or a test, where nothing can be signed.
  const { FILES } = await courseFilesEnv();
  const file = await FILES.get(courseFileKey(media.id));
  if (!file?.body) return mediaJson(refuse('gone'));
  const { type, disposition } = answerOf(media, save);
  return new Response(file.body, {
    headers: {
      ...kept,
      'Content-Type': type,
      'Content-Disposition': disposition,
      'Content-Length': String(file.size),
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
