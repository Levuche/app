'use server';

import { McpToolError } from '@buildbase/sdk/mcp';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { keptOutcome } from '@/lib/agent/buy-action';
import { dashboardActor, freshRequest } from '@/lib/agent/confirm';
import { HELD_ACTIONS } from '@/lib/agent/held-actions';
import { agentRequests, isRequestId } from '@/lib/agent/requests';
import { agentRevocations } from '@/lib/agent/revocations';
import { bb, requireUser } from '@/lib/buildbase';
import { database, fileBucket } from '@/lib/sites';

function back(id: string, outcome?: string): never {
  revalidatePath('/agents');
  redirect(`/agents/requests/${id}${outcome ? `?done=${outcome}` : ''}`);
}

/**
 * Runs what an agent asked for, on the signed-in creator's Confirm
 * (docs/AGENTS.md, "Ask or Allow"). Only the creator whose agent asked can,
 * only while it waits, and only as it was shown: if anything changed while
 * they were looking, the page shows it again instead. It runs once, as the
 * creator, with the same checks as the agent's tool.
 */
export async function confirmAgentRequest(form: FormData) {
  const id = String(form.get('id') ?? '');
  if (!isRequestId(id)) redirect('/agents');
  const user = await requireUser();
  const db = await database();
  const store = agentRequests(db);
  const request = await store.get(id, user.id);
  if (!request) redirect('/agents');
  if (request.status !== 'pending') back(id);

  // An agent disconnected since it asked can't have its requests run.
  const asked = Math.floor(Date.parse(request.createdAt) / 1000);
  if (await agentRevocations(db).ended(user.id, request.clientId, asked)) {
    await store.cancelAgent(user.id, request.clientId);
    back(id);
  }

  const actor = dashboardActor(
    user,
    bb.workspace,
    {
      users: bb.users,
      invitations: bb.invitations,
    },
    bb.addOns
  );
  const env = { db, files: await fileBucket().catch(() => undefined) };
  const fresh = await freshRequest(request, actor, env);
  if (!fresh.ok) back(id, 'cant');
  if (fresh.seen !== String(form.get('seen') ?? '')) back(id, 'changed');
  if (!(await store.claim(id, user.id))) back(id);

  const action = HELD_ACTIONS.get(request.tool)!;
  let checkout: string | null = null;
  try {
    const outcome = await action.run(actor, env, fresh.prepared.args);
    // A buy opens the checkout in the creator's browser; the request keeps
    // only that it started, so the agent never sees where to pay.
    if (typeof outcome.checkout_url === 'string')
      checkout = outcome.checkout_url;
    await store.finish(id, 'done', keptOutcome(outcome));
  } catch (error) {
    const message =
      error instanceof McpToolError
        ? error.message
        : 'Something went wrong in Levuche.';
    await store.finish(id, 'failed', {
      error: error instanceof McpToolError ? error.code : 'error',
      message,
    });
    if (!(error instanceof McpToolError)) console.error(error);
  }
  revalidatePath('/', 'layout');
  if (checkout) redirect(checkout);
  back(id);
}

/** The creator says no: the agent's request ends and nothing happens. */
export async function declineAgentRequest(form: FormData) {
  const id = String(form.get('id') ?? '');
  if (!isRequestId(id)) redirect('/agents');
  const user = await requireUser();
  await agentRequests(await database()).decline(id, user.id);
  back(id);
}
