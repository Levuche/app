// One lead: GET its accounts and history, PATCH its own fields
// ({ displayName, niche, language, country, priority, notes }), each change
// kept in its history.
import { answer, bodyOf, refusal, staffRequest } from '@/lib/lead-api';
import { getLead, updateLead, type LeadFields } from '@/lib/lead-store';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const asked = await staffRequest(request);
  if ('refused' in asked) return asked.refused;
  const detail = await getLead(asked.db, (await params).id);
  return detail
    ? answer(detail)
    : answer({ error: 'No lead with that id.' }, 404);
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
