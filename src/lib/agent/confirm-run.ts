// What one Confirm on the request page (/agents/requests/<id>) does, step by
// step, with every outcome named (docs/AGENTS.md, "Ask or Allow"). The page's
// server action (app/(app)/(main)/agents/requests/[id]/actions.ts) passes in the
// store, the checks and the action, and turns the answer into what the
// creator reads, so a Confirm that doesn't complete always says why. It
// works the same for every kind of request. Type imports only, so its test
// runs without the app's packages.
import type { Fresh } from './confirm.ts';
import type { AgentRequest, agentRequests } from './requests.ts';
import { mayApprove, maySee, type Seat } from './routing.ts';

type Store = Pick<
  ReturnType<typeof agentRequests>,
  'find' | 'claim' | 'finish' | 'cancelAgent'
>;

export interface ConfirmDeps {
  store: Store;
  /**
   * The confirming person's place on the request's page (#786), or null
   * when they aren't on its team or it has no page.
   */
  seat(request: AgentRequest): Promise<Seat | null>;
  /** Whether the agent was disconnected since its creator's ask (seconds). */
  revoked(userId: string, clientId: string, askedAt: number): Promise<boolean>;
  /** The request prepared again as the creator, as the page showed it. */
  fresh(request: AgentRequest): Promise<Fresh>;
  /**
   * Runs the action with the checked arguments. `kept` is what the request
   * keeps as its outcome; `checkout` is where to send the creator, if
   * anywhere (a buy), and is never kept.
   */
  run(
    request: AgentRequest,
    args: Record<string, unknown>
  ): Promise<{ kept: Record<string, unknown>; checkout: string | null }>;
  /** The message an action's refusal shows, or null for any other error. */
  refusal(error: unknown): { code: string; message: string } | null;
  log(message: string, error: unknown): void;
}

/**
 * What came of a Confirm:
 * - `done`: it ran and the request says done (`checkout` for a buy).
 * - `failed`: it ran and didn't work; the request keeps why.
 * - `changed`: something changed since the page was shown; nothing ran.
 * - `cant`: it can't happen now; nothing ran.
 * - `cancelled`: the agent was disconnected; the request ended.
 * - `decided`: it wasn't waiting any more (decided, expired, or taken by
 *   another press); this press did nothing.
 * - `error`: Levuche couldn't check it just now; nothing ran and it's still
 *   waiting, so the creator can press Confirm again.
 * - `not-yours`: they may see it, but it waits on someone else (the owner,
 *   or an owner or admin); nothing ran and it's still waiting.
 * - `missing`: no such request this person may see.
 */
export type ConfirmResult =
  | { kind: 'done'; checkout: string | null }
  | {
      kind:
        | 'failed'
        | 'changed'
        | 'cant'
        | 'cancelled'
        | 'decided'
        | 'error'
        | 'not-yours'
        | 'missing';
    };

/**
 * Runs a waiting request once, on the Confirm of the creator whose agent
 * asked or, when it waits on the owner or an admin, of that person.
 */
export async function confirmRequest(
  deps: ConfirmDeps,
  { id, userId, seen }: { id: string; userId: string; seen: string }
): Promise<ConfirmResult> {
  // Before the claim nothing has run, so any error leaves it waiting.
  let claimed: Claimed | ConfirmResult;
  try {
    claimed = await claim(deps, { id, userId, seen });
  } catch (error) {
    deps.log('Confirm could not check the request', error);
    return { kind: 'error' };
  }
  if ('kind' in claimed) return claimed;
  const { request, args } = claimed;

  // Claimed: it runs once, and what came of it is always written down.
  let ran: Awaited<ReturnType<ConfirmDeps['run']>>;
  try {
    ran = await deps.run(request, args);
  } catch (error) {
    const refused = deps.refusal(error);
    if (!refused) deps.log('Confirmed request failed', error);
    await finish(deps, id, 'failed', {
      error: refused?.code ?? 'error',
      message: refused?.message ?? 'Something went wrong in Levuche.',
    });
    return { kind: 'failed' };
  }
  // It ran, so it's done even if noting that fails: never "failed" for an
  // action that happened.
  await finish(deps, id, 'done', ran.kept);
  return { kind: 'done', checkout: ran.checkout };
}

interface Claimed {
  request: AgentRequest;
  args: Record<string, unknown>;
}

/** The checks before anything runs, then the claim that makes it run once. */
async function claim(
  deps: ConfirmDeps,
  { id, userId, seen }: { id: string; userId: string; seen: string }
): Promise<Claimed | ConfirmResult> {
  const { store } = deps;
  const request = await store.find(id);
  if (!request) return { kind: 'missing' };
  // Routed to the page's owner or admins (routing.ts): the creator who
  // asked sees it but can't confirm it; anyone else doesn't learn it exists.
  const viewer = {
    userId,
    seat:
      request.userId === userId && request.waitingOn === 'you'
        ? null
        : await deps.seat(request),
  };
  if (!maySee(request, viewer)) return { kind: 'missing' };
  if (request.status !== 'pending') return { kind: 'decided' };
  if (!mayApprove(request, viewer)) return { kind: 'not-yours' };
  // An agent disconnected since it asked can't have its requests run.
  const asked = Math.floor(Date.parse(request.createdAt) / 1000);
  if (await deps.revoked(request.userId, request.clientId, asked)) {
    await store.cancelAgent(request.userId, request.clientId);
    return { kind: 'cancelled' };
  }
  const fresh = await deps.fresh(request);
  if (!fresh.ok) return { kind: 'cant' };
  if (fresh.seen !== seen) return { kind: 'changed' };
  if (!(await store.claim(id, userId))) return { kind: 'decided' };
  return { request, args: fresh.prepared.args };
}

/** Notes what came of a running request, trying twice before giving up. */
async function finish(
  deps: ConfirmDeps,
  id: string,
  status: 'done' | 'failed',
  outcome: Record<string, unknown>
) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await deps.store.finish(id, status, outcome);
      return;
    } catch (error) {
      if (attempt === 1)
        deps.log(`Confirmed request could not be marked ${status}`, error);
    }
  }
}
