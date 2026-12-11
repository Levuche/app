'use server';

import { McpToolError } from '@buildbase/sdk/mcp';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { keptOutcome } from '@/lib/agent/buy-action';
import { dashboardActor, freshRequest } from '@/lib/agent/confirm';
import { confirmRequest } from '@/lib/agent/confirm-run';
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
 * creator, with the same checks as the agent's tool. Whatever comes of it,
 * the page they land on says so (`confirmRequest` names every outcome), so a
 * Confirm never leaves a request waiting without a word.
 */
export async function confirmAgentRequest(form: FormData) {
  const id = String(form.get('id') ?? '');
  if (!isRequestId(id)) redirect('/agents');
  const user = await requireUser();
  const db = await database();
  const store = agentRequests(db);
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

  const result = await confirmRequest(
    {
      store,
      revoked: (clientId, askedAt) =>
        agentRevocations(db).ended(user.id, clientId, askedAt),
      fresh: (request) => freshRequest(request, actor, env),
      async run(request, args) {
        const outcome = await HELD_ACTIONS.get(request.tool)!.run(
          actor,
          env,
          args
        );
        // A buy opens the checkout in the creator's browser; the request
        // keeps only that it started, so the agent never sees where to pay.
        return {
          kept: keptOutcome(outcome),
          checkout:
            typeof outcome.checkout_url === 'string'
              ? outcome.checkout_url
              : null,
        };
      },
      refusal: (error) =>
        error instanceof McpToolError
          ? { code: error.code ?? 'refused', message: error.message }
          : null,
      log: (message, error) =>
        console.error(
          JSON.stringify({
            message,
            error: error instanceof Error ? error.message : String(error),
          })
        ),
    },
    { id, userId: user.id, seen: String(form.get('seen') ?? '') }
  );

  if (result.kind === 'missing') redirect('/agents');
  if (result.kind === 'done' || result.kind === 'failed')
    revalidatePath('/', 'layout');
  if (result.kind === 'done' && result.checkout) redirect(result.checkout);
  // The page shows what came of it; these three also need a line of words,
  // since the request is still waiting.
  back(
    id,
    result.kind === 'changed' ||
      result.kind === 'cant' ||
      result.kind === 'error'
      ? result.kind
      : undefined
  );
}

/** The creator says no: the agent's request ends and nothing happens. */
export async function declineAgentRequest(form: FormData) {
  const id = String(form.get('id') ?? '');
  if (!isRequestId(id)) redirect('/agents');
  const user = await requireUser();
  await agentRequests(await database()).decline(id, user.id);
  back(id);
}
