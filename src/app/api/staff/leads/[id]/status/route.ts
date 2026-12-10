// Moves a lead to a new status: POST { status, reason, lookAgainOn }. Only
// the moves allowed from where it is; 422 with the allowed ones otherwise.
import { answer, bodyOf, refusal, staffRequest } from '@/lib/lead-api';
import { setStatus } from '@/lib/lead-store';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const body = await bodyOf(request);
  if (!body) return answer({ error: 'Send the status as JSON.' }, 400);
  const result = await setStatus(
    asked.db,
    (await params).id,
    {
      status: String(body.status ?? ''),
      reason: typeof body.reason === 'string' ? body.reason : null,
      lookAgainOn:
        typeof body.lookAgainOn === 'string' ? body.lookAgainOn : null,
    },
    asked.actor
  );
  return result.ok ? answer(result) : refusal(result);
}
