// Selling > Requests' actions (#395): start, deliver, replace the file,
// charge the rest of a deposit, or turn a request down with a full refund.
// A person's press only: an AI agent's call is refused with 403 before
// anything is read, then a post from another site, then anyone who can't
// change what's on sale (`sell`: the owner and admins). Buildbase checks
// `workspace:selling:manage` again on every call. The kill switch doesn't
// stop these: a creator can always finish or refund what was paid for.
// The work itself is in src/lib/selling/request-actions.ts.
import { after, type NextRequest } from 'next/server';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { refuseCrossSiteFormPost } from '@/lib/same-origin';
import { refuseAgentRequest } from '@/lib/selling/person-only';
import { handleRequestAction } from '@/lib/selling/request-actions';
import { serviceMail } from '@/lib/selling/service-mail-settings';
import { emailFirst } from '@/lib/guest';
import { databases, fileBucket, getSite } from '@/lib/sites';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string; orderId: string }> }
) {
  const refused =
    refuseAgentRequest(request) ?? refuseCrossSiteFormPost(request);
  if (refused) return refused;
  const { workspaceId, orderId } = await params;
  const access = await getSite(workspaceId);
  const { site, allows } = access;
  return handleRequestAction({
    request,
    // A guest sells nothing until they give an email (#1276).
    allowed: allows('sell') && !emailFirst(access, 'sell'),
    siteId: site.id,
    orderId,
    env: await databases(),
    bucket: fileBucket,
    work: {
      serverUrl: buildbase.serverUrl,
      sessionId: await currentSessionId(),
      workspaceId: site.workspaceId,
    },
    mail: serviceMail(),
    later: (work) => after(work),
  });
}
