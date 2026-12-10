// Looks leads up by handle, link or name before saving one (A9):
// GET ?q=<link or handle>&q=…&platform=instagram.
import { answer, staffRequest } from '@/lib/lead-api';
import { findLeads } from '@/lib/lead-store';
import { isLeadPlatform } from '@/lib/leads';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const asked = await staffRequest(request);
  if ('refused' in asked) return asked.refused;
  const params = new URL(request.url).searchParams;
  const platform = params.get('platform');
  const queries = params.getAll('q');
  if (!queries.length)
    return answer({ error: 'Add ?q= with a handle, link or name.' }, 422);
  return answer({
    leads: await findLeads(
      asked.db,
      queries,
      isLeadPlatform(platform) ? platform : null
    ),
  });
}
