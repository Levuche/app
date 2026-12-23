// Preview: opens the draft at its preview link on the sites Worker
// (src/lib/preview-link.ts), making one for a day first when none is
// working, in one press from the editor or Publish (preview-button.tsx). Whoever may publish the page may do it, as they
// may make a link in Settings; a showcase has no such link. A form
// post from this app only, so another site can't turn a link on.
import { refuseCrossSiteFormPost } from '@/lib/same-origin';
import { siteStore } from '@/lib/db';
import { previewAddress } from '@/lib/preview-link';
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
  const { site, allows, userId } = await getSite(workspaceId);
  const back = new URL(`/sites/${workspaceId}/edit`, request.url);
  if (!allows('publish') || site.showcaseFor)
    return Response.redirect(back, 303);
  const store = siteStore(await database(), { workspaceId });
  const wanted = (await request.formData().catch(() => null))?.get('page');
  const link = await store.openPreview(site.id, userId);
  if (!link) return Response.redirect(back, 303);
  // The page the editor shows (#22): one of this site's, else Home.
  const page = wanted
    ? (await store.pages(site.id)).find(
        (one) => one.id === wanted && !one.removed
      )
    : null;
  return new Response(null, {
    status: 303,
    headers: {
      ...headers,
      Location: `${previewAddress(site.handle, link.code)}${page?.path ? `/${page.path}` : ''}`,
    },
  });
}
