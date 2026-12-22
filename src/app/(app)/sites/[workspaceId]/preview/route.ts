// Preview: opens the draft at its private preview link, turning the link
// on first when it's off, in one press from the editor or Publish
// (preview-button.tsx). Whoever may publish the page may do it, as they
// may turn the link on in Settings; a showcase has no such link. A form
// post from this app only, so another site can't turn a link on.
import { refuseCrossSiteFormPost } from '@/lib/same-origin';
import { siteStore } from '@/lib/db';
import { database, getSite } from '@/lib/sites';

export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store' };

export async function POST(
  request: Request,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const refused = refuseCrossSiteFormPost(request);
  if (refused) return refused;
  const { workspaceId } = await params;
  const { site, allows } = await getSite(workspaceId);
  const back = new URL(`/sites/${workspaceId}/edit`, request.url);
  if (!allows('publish') || site.showcaseFor)
    return Response.redirect(back, 303);
  const store = siteStore(await database(), { workspaceId });
  const token = await store.openPreview(site.id);
  if (!token) return Response.redirect(back, 303);
  return new Response(null, {
    status: 303,
    headers: {
      ...headers,
      Location: new URL(`/draft/${token}`, request.url).toString(),
    },
  });
}
