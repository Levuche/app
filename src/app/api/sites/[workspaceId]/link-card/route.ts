// Reads the page a link card points to, for the page editor (#5):
// POST { link, kind? } answers { ok: details } or { error }; kind 'player'
// reads a player section's title and cover instead (#255). A route rather than a
// server action, because Next.js runs a page's server actions one at a time
// and a slow page here held up every save after it (lib/link-card.ts).
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { type NextRequest, NextResponse } from 'next/server';
import { readLinkCard } from '@/lib/link-card';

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
    kind?: unknown;
  } | null;
  const answer = await readLinkCard(workspaceId, body?.link, body?.kind);
  return NextResponse.json(answer, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
