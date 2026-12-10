// Adds a social account to a lead: POST { link, platform, followers,
// source, isPrimary, hasLinkPage, canMessage }; 409 when a lead holds it.
import { answer, bodyOf, refusal, staffRequest } from '@/lib/lead-api';
import { addAccount, type AccountInput } from '@/lib/lead-store';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const body = await bodyOf(request);
  if (!body || typeof body.link !== 'string')
    return answer({ error: 'Send { link } as JSON.' }, 400);
  const result = await addAccount(
    asked.db,
    (await params).id,
    body as unknown as AccountInput,
    asked.actor
  );
  return result.ok ? answer(result, 201) : refusal(result);
}
