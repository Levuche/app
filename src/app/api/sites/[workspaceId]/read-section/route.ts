// Reads what a section shows from its own site (a GitHub profile, a
// channel's videos, a blog's posts: blocks.ts READ_BLOCKS) and keeps it on
// the section, for the page editor (#12, #253): POST { blockId, savedAt }
// answers { ok: { data, updatedAt, savedAt } } or { error }. A route
// rather than a server action, so a slow site doesn't hold up the
// editor's saves (lib/section-read.ts).
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { type NextRequest, NextResponse } from 'next/server';
import { readSectionInto } from '@/lib/section-read';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  // Only the editor's own fetch: a JSON body from this site.
  const refused = refuseCrossSiteAuthPost(request);
  if (refused) return refused;
  const { workspaceId } = await params;
  const body = (await request.json().catch(() => null)) as {
    blockId?: unknown;
    savedAt?: unknown;
  } | null;
  const answer = await readSectionInto(
    workspaceId,
    body?.blockId,
    body?.savedAt
  );
  return NextResponse.json(answer, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
