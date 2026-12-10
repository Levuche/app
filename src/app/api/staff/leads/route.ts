// The lead dashboard's list and new leads (Levuche team only, plan section
// 7). GET filters like the table: ?q=&status=a,b&platform=&niche=&language=
// &created=7&view=&batch=&sort=&page=. POST { displayName, niche, language,
// country, priority, notes, researchBatchId, accounts: [{ link, platform,
// followers, source, isPrimary, hasLinkPage, canMessage }] } saves a lead;
// 409 with the lead's id when an account is already one's (A3).
import { answer, bodyOf, refusal, staffRequest } from '@/lib/lead-api';
import { syncLeadShowcases } from '@/lib/lead-pages';
import {
  createLead,
  LEAD_VIEWS,
  listLeads,
  type AccountInput,
  type LeadFilter,
  type LeadView,
} from '@/lib/lead-store';
import { isLeadPlatform, isLeadStatus } from '@/lib/leads';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const asked = await staffRequest(request);
  if ('refused' in asked) return asked.refused;
  const params = new URL(request.url).searchParams;
  const sort = params.get('sort');
  const view = params.get('view');
  const platform = params.get('platform');
  const filter: LeadFilter = {
    q: params.get('q') ?? undefined,
    statuses: (params.get('status') ?? '').split(',').filter(isLeadStatus),
    platform: isLeadPlatform(platform) ? platform : null,
    niche: params.get('niche'),
    language: params.get('language'),
    createdDays: Number(params.get('created')) || null,
    researchBatchId: params.get('batch'),
    view: view && view in LEAD_VIEWS ? (view as LeadView) : null,
    sort:
      sort === 'updated' || sort === 'followers' || sort === 'name'
        ? sort
        : 'created',
  };
  const page = Number.parseInt(params.get('page') ?? '1', 10) || 1;
  // Claimed and expired come from the showcase itself (plan B7, B8).
  await syncLeadShowcases(asked.db);
  return answer(await listLeads(asked.db, filter, page, 50));
}

export async function POST(request: Request) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const body = await bodyOf(request);
  if (!body) return answer({ error: 'Send the lead as JSON.' }, 400);
  const result = await createLead(
    asked.db,
    {
      displayName: body.displayName as string,
      niche: body.niche as string,
      language: body.language as string,
      country: body.country as string,
      priority: body.priority as string,
      notes: body.notes as string,
      researchBatchId: body.researchBatchId as string,
      accounts: Array.isArray(body.accounts)
        ? (body.accounts as AccountInput[])
        : [],
    },
    asked.actor
  );
  if (!result.ok) return refusal(result);
  return answer(result, 201);
}
