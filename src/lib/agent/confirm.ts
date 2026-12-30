// The creator's side of a request (docs/AGENTS.md, "Ask or Allow"): the
// confirm page prepares the action again as the signed-in creator, shows
// what changed since the agent asked, and runs it only on Confirm, once.
import type { IUserProfile } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { Actor, WorkspaceActions } from '../ops/access.ts';
import type { ActionEnv, Prepared } from './held.ts';
import { HELD_ACTIONS } from './held-actions.ts';
import type { AgentRequest } from './requests.ts';

/** The signed-in creator, acting from the dashboard. */
export const dashboardActor = (
  user: Pick<IUserProfile, 'id'>,
  workspace: WorkspaceActions,
  team?: Actor['team'],
  addOns?: Actor['addOns'],
  stopUnsold?: Actor['stopUnsold']
): Actor => ({
  userId: user.id,
  via: 'dashboard',
  workspace,
  team,
  addOns,
  stopUnsold,
});

/** What a request comes to now, or why it can't happen now. */
export type Fresh =
  | { ok: true; prepared: Prepared; seen: string; changed: string[] }
  | { ok: false; message: string };

/** What each part of a request's basis is, in the creator's words. */
const BASIS_WORDS: Record<string, string> = {
  draft_changed_at: 'The draft changed.',
  live_version: 'The live version changed.',
  handle: 'The page’s address changed.',
  status: 'The page went live, offline or was paused.',
  hidden: 'Whether search engines may list the page changed.',
  preview_on: 'A preview link was made or ended.',
  role: 'Their role on the page changed.',
  member: 'They joined or left the page.',
  invited: 'Their invitation changed.',
  paid: 'The page was bought meanwhile.',
  price: 'The price changed.',
  owned: 'The page got the pack meanwhile.',
  short_link: 'The short link changed.',
  policy_draft: 'The policy’s draft changed.',
  policy_newest: 'A newer version of the policy was published.',
  policy_live: 'The policy on the live page changed.',
};

async function sha256(text: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

/**
 * Prepares the request's action again as the creator: its summary now,
 * what changed since the agent asked, and a fingerprint of what the
 * creator is shown, so a Confirm runs only what they saw.
 */
export async function freshRequest(
  request: AgentRequest,
  actor: Actor,
  env: ActionEnv
): Promise<Fresh> {
  const action = HELD_ACTIONS.get(request.tool);
  if (!action)
    return { ok: false, message: 'Levuche can’t do this kind of request.' };
  try {
    const prepared = await action.prepare(actor, env, request.args);
    // The agent was told the price in dollars and the creator sees their own
    // currency: another currency isn't a price that changed.
    const { currency } = prepared.basis;
    const sameMoney =
      request.basis.currency === undefined ||
      request.basis.currency === currency;
    const changed = Object.keys(request.basis)
      .filter((key) => key !== 'currency' && (sameMoney || key !== 'price'))
      .filter(
        (key) =>
          JSON.stringify(request.basis[key]) !==
          JSON.stringify(prepared.basis[key])
      )
      .map((key) => BASIS_WORDS[key] ?? 'The page changed.');
    const seen = await sha256(
      JSON.stringify([request.id, prepared.args, prepared.basis])
    );
    return { ok: true, prepared, seen, changed: [...new Set(changed)] };
  } catch (error) {
    if (error instanceof McpToolError)
      return { ok: false, message: error.message };
    throw error;
  }
}
