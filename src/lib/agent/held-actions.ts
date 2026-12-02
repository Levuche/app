// Every action beyond the draft, by tool name (docs/AGENTS.md, "Ask or
// Allow"): the agent's tools are made from these, and the confirm page runs
// a request through the same one, so both apply the same checks.
import type { HeldAction } from './held.ts';
import { linkPolicyActions } from './link-policy-actions.ts';
import { liveActions } from './live-actions.ts';
import { deleteActions, manageActions } from './manage-actions.ts';
import { teamActions } from './team-actions.ts';
import { buySectionPack, buySite } from './buy-action.ts';

export const HELD_ACTIONS: ReadonlyMap<string, HeldAction> = new Map(
  [
    ...liveActions,
    ...linkPolicyActions,
    ...manageActions,
    ...deleteActions,
    ...teamActions,
    buySite,
    buySectionPack,
  ].map((action) => [action.tool, action])
);
