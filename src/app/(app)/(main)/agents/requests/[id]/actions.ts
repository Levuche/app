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
import { mayDecline } from '@/lib/agent/routing';
import { bb, currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { closedHere } from '@/lib/closed-here';
import { addOnsHere } from '@/lib/currency-here';
import { isGuest, savePageHref } from '@/lib/guest';
import { agentRequestNeedsEmail } from '@/lib/guest-upgrade';
import { database, fileBucket } from '@/lib/sites';
import { askStopUnsold } from '@/lib/selling/sold';
import { noticeOfAction } from '@/lib/team-notices';
import { tellTeamLater } from '@/lib/tell-team';
import { seatOn } from '@/lib/waiting-requests';

function back(id: string, outcome?: string): never {
  revalidatePath('/agents');
  redirect(`/agents/requests/${id}${outcome ? `?done=${outcome}` : ''}`);
}

/**
 * Runs what an agent asked for, on the signed-in creator's Confirm
 * (docs/AGENTS.md, "Ask or Allow"). Only whoever it waits on can (the
 * creator whose agent asked, or the page's owner or an owner or admin,
 * #786), only while it waits, and only as it was shown: if anything changed while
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
  // A guest confirming a buy, or anything about the team, gives an email
  // first, as at Buy (#1108, #1273).
  const asked = await store.find(id);
  if (
    asked &&
    agentRequestNeedsEmail(HELD_ACTIONS.get(asked.tool)?.group, {
      guest: isGuest(user),
    })
  )
    redirect(asked.workspaceId ? savePageHref(asked.workspaceId) : '/');
  const actor = dashboardActor(
    user,
    bb.workspace,
    {
      users: bb.users,
      invitations: bb.invitations,
    },
    addOnsHere,
    async (workspaceId) =>
      askStopUnsold(workspaceId, {
        serverUrl: buildbase.serverUrl,
        sessionId: await currentSessionId(),
      })
  );
  const env = {
    db,
    files: await fileBucket().catch(() => undefined),
    closed: await closedHere(),
  };

  const result = await confirmRequest(
    {
      store,
      seat: (request) => seatOn(request.workspaceId),
      revoked: (userId, clientId, askedAt) =>
        agentRevocations(db).ended(userId, clientId, askedAt),
      fresh: (request) => freshRequest(request, actor, env),
      async run(request, args) {
        const outcome = await HELD_ACTIONS.get(request.tool)!.run(
          actor,
          env,
          args
        );
        const notice = noticeOfAction(request.tool, args, outcome);
        if (notice && request.workspaceId)
          await tellTeamLater({
            workspaceId: request.workspaceId,
            by: user.id,
            notice,
          });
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
  // The page shows what came of it; these four also need a line of words,
  // since the request is still waiting.
  back(
    id,
    result.kind === 'changed' ||
      result.kind === 'cant' ||
      result.kind === 'error' ||
      result.kind === 'not-yours'
      ? result.kind
      : undefined
  );
}

/**
 * Someone it waits on says no, or the creator whose agent asked takes it
 * back: the agent's request ends and nothing happens.
 */
export async function declineAgentRequest(form: FormData) {
  const id = String(form.get('id') ?? '');
  if (!isRequestId(id)) redirect('/agents');
  const user = await requireUser();
  const store = agentRequests(await database());
  const request = await store.find(id);
  if (!request) redirect('/agents');
  const mine = request.userId === user.id;
  const seat = mine ? null : await seatOn(request.workspaceId);
  if (!mayDecline(request, { userId: user.id, seat })) redirect('/agents');
  await store.decline(id, user.id);
  back(id);
}
