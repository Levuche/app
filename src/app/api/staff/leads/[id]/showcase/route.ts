// Makes a lead's page a showcase (leads, phase 2): POST { account,
// platform } for an account on any platform, or {} for the lead's primary
// account. An account that is another lead's is refused, and so is a lead
// marked do not contact, or a page the team member can't edit.
import { bb } from '@/lib/buildbase';
import { answer, bodyOf, pageRefusal, staffRequest } from '@/lib/lead-api';
import { leadTest, makeLeadShowcase } from '@/lib/lead-pages';
import { isLeadPlatform } from '@/lib/leads';
import { readShowcaseFor } from '@/lib/showcase';
import { mayMakeShowcase } from '@/lib/showcase-access';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const body = await bodyOf(request);
  if (!body) return answer({ error: 'Send the showcase as JSON.' }, 400);
  const typed = typeof body.account === 'string' ? body.account.trim() : '';
  const account = typed
    ? readShowcaseFor(
        typed,
        isLeadPlatform(body.platform) ? body.platform : undefined
      )
    : null;
  if (typed && !account)
    return answer(
      { error: 'That isn’t an account: give its profile link or @name.' },
      422
    );
  const { id } = await params;
  // Asked again: the page may have been claimed since it was linked.
  const linked = (await leadTest(asked.db, id))?.siteId;
  if (
    linked &&
    !(await mayMakeShowcase(asked.db, linked, (workspaceId) =>
      bb.workspace.permissions(workspaceId)
    ))
  )
    return pageRefusal({ kind: 'not-member' });
  const result = await makeLeadShowcase(asked.db, id, account, asked.actor);
  return result.ok ? answer(result) : pageRefusal(result);
}
