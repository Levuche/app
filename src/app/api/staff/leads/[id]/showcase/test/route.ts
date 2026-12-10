// Records the team's check of a lead's showcase on a phone, a tablet and a
// computer (leads, phase 2): POST { notes }, such as "email card hidden".
import { answer, bodyOf, pageRefusal, staffRequest } from '@/lib/lead-api';
import { recordShowcaseTest } from '@/lib/lead-pages';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const body = await bodyOf(request);
  if (!body) return answer({ error: 'Send the check as JSON.' }, 400);
  const result = await recordShowcaseTest(
    asked.db,
    (await params).id,
    body.notes,
    asked.actor
  );
  return result.ok ? answer(result) : pageRefusal(result);
}
