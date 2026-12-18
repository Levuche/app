// One lead: GET its accounts, history and page (its showcase and working
// share link, phase 2), PATCH its own fields
// ({ displayName, niche, language, country, priority, notes }), each change
// kept in its history.
import { answer, bodyOf, refusal, staffRequest } from '@/lib/lead-api';
import { leadPage, leadTest, syncLeadShowcases } from '@/lib/lead-pages';
import { getLead, updateLead, type LeadFields } from '@/lib/lead-store';
import { showcaseLinkPath } from '@/lib/showcase';
import { appUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const asked = await staffRequest(request);
  if ('refused' in asked) return asked.refused;
  const id = (await params).id;
  // Claimed and expired come from the showcase itself (plan B7, B8).
  await syncLeadShowcases(asked.db);
  const detail = await getLead(asked.db, id);
  if (!detail) return answer({ error: 'No lead with that id.' }, 404);
  const tested = await leadTest(asked.db, id);
  const page = tested
    ? await leadPage(asked.db, tested, { withLink: true })
    : null;
  return answer({
    ...detail,
    page: page && {
      ...page,
      link: page.link && {
        url: `${appUrl}${showcaseLinkPath(page.link.token, page.link.handle)}`,
        endsAt: page.link.endsAt,
        permanent: page.link.permanent,
      },
    },
  });
}

const FIELDS = [
  'displayName',
  'niche',
  'language',
  'country',
  'priority',
  'notes',
] as const;

export async function PATCH(request: Request, { params }: Params) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const body = await bodyOf(request);
  if (!body) return answer({ error: 'Send the changes as JSON.' }, 400);
  const fields: LeadFields = {};
  for (const key of FIELDS)
    if (key in body) fields[key] = body[key] as string | null;
  const result = await updateLead(
    asked.db,
    (await params).id,
    fields,
    asked.actor
  );
  return result.ok ? answer(result) : refusal(result);
}
