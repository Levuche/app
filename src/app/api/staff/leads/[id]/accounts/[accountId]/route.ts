// One of a lead's accounts: PATCH its link, followers, source or flags;
// DELETE removes it (a lead keeps at least one).
import { answer, bodyOf, refusal, staffRequest } from '@/lib/lead-api';
import {
  removeAccount,
  updateAccount,
  type AccountInput,
} from '@/lib/lead-store';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string; accountId: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const body = await bodyOf(request);
  if (!body) return answer({ error: 'Send the changes as JSON.' }, 400);
  const { id, accountId } = await params;
  const result = await updateAccount(
    asked.db,
    id,
    accountId,
    body as Partial<AccountInput>,
    asked.actor
  );
  return result.ok ? answer(result) : refusal(result);
}

export async function DELETE(request: Request, { params }: Params) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const { id, accountId } = await params;
  const result = await removeAccount(asked.db, id, accountId, asked.actor);
  return result.ok ? answer(result) : refusal(result);
}
