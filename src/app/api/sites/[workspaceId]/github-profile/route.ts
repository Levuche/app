// Reads the GitHub profile a GitHub profile section links to and keeps it
// on the section, for the page editor (#12): POST { blockId, savedAt }
// answers { ok: { data, updatedAt, savedAt } } or { error }. A route
// rather than a server action, so a slow GitHub doesn't hold up the
// editor's saves (lib/github-profile-read.ts).
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { type NextRequest, NextResponse } from 'next/server';
import { readGitHubProfileInto } from '@/lib/github-profile-read';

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
  const answer = await readGitHubProfileInto(
    workspaceId,
    body?.blockId,
    body?.savedAt
  );
  return NextResponse.json(answer, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
