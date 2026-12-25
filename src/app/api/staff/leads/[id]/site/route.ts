// A lead's Levuche page (leads, phase 2): POST { address } or { siteId }
// links one, moving a lead at researched or qualified to page_created;
// DELETE unlinks it (the page itself stays as it is). A page is on one
// lead only, a lead marked do not contact gets none, and the page must be
// one the team member may edit, or a showcase already.
import { bb } from '@/lib/buildbase';
import { answer, bodyOf, pageRefusal, staffRequest } from '@/lib/lead-api';
import { linkLeadSite, siteIdOfHandle, unlinkLeadSite } from '@/lib/lead-pages';
import { mayMakeShowcase } from '@/lib/showcase-access';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const body = await bodyOf(request);
  if (!body) return answer({ error: 'Send the page as JSON.' }, 400);
  const siteId =
    typeof body.siteId === 'string' && body.siteId
      ? body.siteId
      : typeof body.address === 'string'
        ? await siteIdOfHandle(asked.db, body.address)
        : null;
  if (!siteId)
    return answer({ error: 'No Levuche page at that address.' }, 404);
  if (
    !(await mayMakeShowcase(asked.db, siteId, (id) =>
      bb.workspace.permissions(id)
    ))
  )
    return pageRefusal({ kind: 'not-member' });
  const result = await linkLeadSite(
    asked.db,
    (await params).id,
    siteId,
    asked.actor
  );
  return result.ok ? answer(result) : pageRefusal(result);
}

export async function DELETE(request: Request, { params }: Params) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const result = await unlinkLeadSite(asked.db, (await params).id, asked.actor);
  return result.ok ? answer(result) : pageRefusal(result);
}
