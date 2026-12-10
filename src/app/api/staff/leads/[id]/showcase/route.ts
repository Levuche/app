// Makes a lead's page a showcase (leads, phase 2): POST { account,
// platform } for an account on any platform, or {} for the lead's primary
// account. An account that is another lead's is refused, and so is a lead
// marked do not contact.
import { answer, bodyOf, pageRefusal, staffRequest } from '@/lib/lead-api';
import { makeLeadShowcase } from '@/lib/lead-pages';
import { isLeadPlatform } from '@/lib/leads';
import { readShowcaseFor } from '@/lib/showcase';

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
  const result = await makeLeadShowcase(
    asked.db,
    (await params).id,
    account,
    asked.actor
  );
  return result.ok ? answer(result) : pageRefusal(result);
}
