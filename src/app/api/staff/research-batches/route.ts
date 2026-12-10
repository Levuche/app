// Research batches (Levuche team only): GET the latest with how many leads
// each found and how many were already there (A10); POST { brief } starts
// one and answers its id, to attach new leads to.
import { answer, bodyOf, staffRequest } from '@/lib/lead-api';
import { listBatches, startBatch } from '@/lib/lead-store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const asked = await staffRequest(request);
  if ('refused' in asked) return asked.refused;
  return answer({ batches: await listBatches(asked.db) });
}

export async function POST(request: Request) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const body = await bodyOf(request);
  const result = await startBatch(
    asked.db,
    String(body?.brief ?? ''),
    asked.actor
  );
  if (result.ok) return answer(result, 201);
  return 'kind' in result
    ? answer({ error: 'Too many changes this minute. Try again shortly.' }, 429)
    : answer({ error: result.problem }, 422);
}
