// Opens a short Share link pasted in the page editor (#249): POST { link }
// answers { ok: fullLink } or { error }. A route rather than a server
// action, as link-card's, so a slow service holds up no save.
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { type NextRequest, NextResponse } from 'next/server';
import { readShareLink } from '@/lib/share-link-read';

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
    link?: unknown;
  } | null;
  const answer = await readShareLink(workspaceId, body?.link);
  return NextResponse.json(answer, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
