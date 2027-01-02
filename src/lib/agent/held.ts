// Actions beyond the draft (docs/AGENTS.md, "Ask or Allow"): publishing,
// deleting, the team, buying. Each one is a HeldAction: `prepare` runs every
// check and writes the summary the creator reads, from the checked
// arguments only, never the agent's own words; `run` does it. The agent's
// tool (heldTool) prepares, then either runs at once, when the creator chose
// "Allow without asking" for its group, or files a request and answers with
// a confirm link the creator opens in Levuche. The confirm page prepares
// again, as the signed-in creator, and runs only on their Confirm. Every
// call is kept in agent_requests, as the record of what agents did.
import type { D1Database } from '@cloudflare/workers-types';
import {
  defineMcpTool,
  McpToolError,
  type McpToolDefinition,
} from '@buildbase/sdk/mcp';
import type { FileBucket } from '../files.ts';
import { type Actor, siteAccess } from '../ops/access.ts';
import { ACTIONS } from '../permissions.ts';
import { appUrl } from '../site.ts';
import { noticeOfAction } from '../team-notices.ts';
import {
  type AgentGroup,
  agentRequests,
  type AgentRequest,
  isSettableGroup,
} from './requests.ts';
import {
  type Approver,
  cleanAgentName,
  WAITING_TEXT,
  type WaitingOn,
  waitingOnFor,
} from './routing.ts';
import { type AgentContext, agentActor, inputOf } from './tools.ts';
import { describeTool } from './tool-words.ts';

/** What an action may use besides Buildbase. */
export interface ActionEnv {
  db: D1Database;
  files?: FileBucket;
  /** The creator confirms from a place Levuche doesn't sell in (closed-here.ts). */
  closed?: boolean;
}

/** An action, checked and ready to run or to ask about. */
export interface Prepared {
  /** The site's workspace id, when the action is on a site. */
  workspaceId: string | null;
  /** The checked arguments: what run gets, and what a request keeps. */
  args: Record<string, unknown>;
  /** What will happen, in the creator's words, with every address in full. */
  summary: string;
  /** What it rests on now, to see what changed before a Confirm. */
  basis: Record<string, unknown>;
}

export interface HeldAction {
  tool: string;
  group: AgentGroup;
  title: string;
  /** What it is for, in everyday words: people read it (tool-words.ts). */
  description: string;
  /** What to send, what comes back and the tools next to it, for the AI app. */
  details: string;
  /** The tool's own arguments; request_key is added by heldTool. */
  properties: Record<string, unknown>;
  required: string[];
  /**
   * The destructiveHint: true when it removes or replaces something that
   * visitors, the team or the account have now (a live version, an address, a
   * role), false when it only adds. AI apps ask the person before each
   * destructive call.
   */
  destructive: boolean;
  /**
   * The openWorldHint: true when it reaches someone or something outside
   * Levuche, as an email to a person or a read of another site. Left out, no.
   */
  openWorld?: boolean;
  /**
   * Who may approve it whoever asks (#786): the owner alone (Seller terms,
   * payments) or an owner or admin (Put on sale, refunds, a publish that
   * sells). Left out, whoever may take the action approves their own
   * agent's request. With one, `prepare` lets a creator who can't take the
   * step file it, and the request waits on that person instead.
   */
  approver?: Approver;
  /** A launch request: it waits 7 days, like a selling one. */
  launch?: boolean;
  /** Checks everything and refuses with McpToolError, or answers Prepared. */
  prepare(
    actor: Actor,
    env: ActionEnv,
    input: Record<string, unknown>
  ): Promise<Prepared>;
  /** Does it, with checked arguments; refuses with McpToolError. */
  run(
    actor: Actor,
    env: ActionEnv,
    args: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
}

/**
 * The scope each group needs; buying and the team have their own. Selling
 * requests need only `sites:read` (#786, owner 10 Dec 2026): claude.ai
 * never grants a step-up scope (#742), and nothing in the group happens
 * until someone who may decide confirms it in Levuche.
 */
export const GROUP_SCOPES: Record<AgentGroup, string> = {
  live: 'sites:live',
  manage: 'sites:manage',
  delete: 'sites:delete',
  team: 'sites:team',
  billing: 'sites:billing',
  selling: 'sites:read',
};

/**
 * What a first sign-in asks for (stack.ts): every permission a tool on /mcp
 * needs, since claude.ai's connector never asks for one later (#742). A
 * permission only lets a tool ask: each change beyond the draft still waits
 * for the creator's Confirm unless they chose Allow for its group, and
 * buying always waits.
 */
export const SIGN_IN_SCOPES = [
  ...new Set(['sites:read', 'sites:edit', ...Object.values(GROUP_SCOPES)]),
];

/**
 * Who a new request waits on: the agent's creator, unless the action names
 * an approver they aren't (routing.ts). Asks Buildbase for their role as
 * the creator's own session, like every tool.
 */
async function waitingOnOf(
  action: HeldAction,
  actor: Actor,
  env: ActionEnv,
  workspaceId: string | null
): Promise<WaitingOn> {
  if (!action.approver) return 'you';
  if (!workspaceId) return action.approver;
  const access = await siteAccess(actor, env.db, workspaceId);
  if (!access.ok) return action.approver;
  return waitingOnFor(action.approver, {
    isOwner: access.isOwner,
    canSell: access.may(ACTIONS.sell),
  });
}

// Held actions open their site the same way as every tool (tools.ts).
export { actorSite, refusal } from './tools.ts';

/** A yes or no argument, or the refusal. */
export function flag(value: unknown, name: string) {
  if (typeof value !== 'boolean')
    throw new McpToolError(`${name} is true or false.`, {
      code: 'invalid_arguments',
    });
  return value;
}

/** Where the creator confirms a request. */
export const confirmUrl = (id: string) => `${appUrl}/agents/requests/${id}`;

/** Who a waiting request waits on, in words an agent passes on. */
const WAITING_NEXT: Record<Exclude<WaitingOn, 'you'>, string> = {
  owner:
    'Only the page’s owner can confirm this. Tell the creator it is waiting for the page owner, who sees it in Levuche (confirm_url opens it for them). Nothing happens until the owner confirms. Call get_request with request_id to see what came of it.',
  owner_or_admin:
    'Only the page’s owner or an admin can confirm this. Tell the creator it is waiting for an owner or admin, who sees it in Levuche (confirm_url opens it for them). Nothing happens until one of them confirms. Call get_request with request_id to see what came of it.',
};

/** What Stripe or Buildbase still has to do, in words an agent passes on. */
const OUTSIDE_NEXT = {
  stripe:
    'It was confirmed in Levuche and Stripe is finishing its part. There is nothing for you or the creator to do. Call get_request later to see when it is done.',
  buildbase:
    'It was confirmed in Levuche and Levuche’s store is finishing its part. There is nothing for you or the creator to do. Call get_request later to see when it is done.',
} as const;

/**
 * A request as the agent sees it. While it waits, `waiting_on` says who may
 * confirm it ('you' is the creator the agent works for, else 'owner' or
 * 'owner_or_admin'); once it's decided it waits on none of them.
 */
export function requestAnswer(request: AgentRequest) {
  const base = {
    request_id: request.id,
    status: request.status,
    summary: request.summary,
  };
  if (request.status === 'pending') {
    const routed = request.waitingOn !== 'you';
    return {
      ...base,
      waiting_on: request.waitingOn,
      status: routed
        ? `waiting_for_${request.waitingOn}`
        : 'waiting_for_creator',
      ...(routed
        ? { waiting_for: WAITING_TEXT[request.waitingOn as 'owner'] }
        : {}),
      confirm_url: confirmUrl(request.id),
      expires_at: request.expiresAt,
      next: routed
        ? WAITING_NEXT[request.waitingOn as Exclude<WaitingOn, 'you'>]
        : 'Give the creator confirm_url and ask them to look it over and confirm it in Levuche. Nothing happens until they do. Call get_request with request_id to see what came of it.',
    };
  }
  if (request.status === 'done' && request.waitingOutside)
    return {
      ...base,
      status: `waiting_on_${request.waitingOutside}`,
      outcome: request.outcome,
      next: OUTSIDE_NEXT[request.waitingOutside],
    };
  return { ...base, outcome: request.outcome };
}

const REQUEST_KEY = {
  type: 'string',
  description:
    'Your own id for this request (1 to 100 letters, digits, - or _). Sending the same key again answers with the same request, never a second one.',
  pattern: '^[A-Za-z0-9_-]{1,100}$',
} as const;

/** What the creator sees when a tool asks them, and what each answer does. */
const ASKED =
  'They get a link from the AI app that shows what will change: Confirm does it, Decline stops it, and with no answer nothing changes.';

/** The same for the AI app: what the answer holds while it waits. */
const WAITS =
  'while it waits, the answer has status waiting_for_creator and confirm_url, the page to confirm on. get_request says what came of it.';

/**
 * What a held tool says about asking: `people` in everyday words, between
 * what the tool is for and its details, and `app` at the start of its
 * details. Facts about the answer, never what the agent should do. Only a
 * group the creator can set to Allow (requests.ts) says that it may happen
 * at once. levuche.com/agents/tools says this once for all of them and takes
 * these sentences out by their words (Levuche/website, agent-tool-words.ts):
 * change both together.
 */
function waitingWords(action: HeldAction): { people: string; app: string } {
  if (action.approver)
    return {
      people: `Levuche always asks someone who may decide first. ${ASKED}`,
      app: 'while it waits, the answer has status waiting_for_creator, or waiting_for_owner or waiting_for_owner_or_admin when that is someone else, with confirm_url and waiting_on. get_request says what came of it.',
    };
  if (!isSettableGroup(action.group))
    return {
      people: `Levuche always asks the creator first (the person the AI app works for). ${ASKED} After Confirm they see the checkout page, and nothing is charged until they pay there themselves.`,
      app: WAITS,
    };
  return {
    people: `Levuche first asks the creator (the person the AI app works for). ${ASKED} If they chose “Allow without asking” in Levuche, it is done right away.`,
    app: `${WAITS} Allowed without asking, the answer has status done.`,
  };
}

/** The agent's tool for an action: run at once or ask the creator. */
export function heldTool(
  action: HeldAction
): McpToolDefinition<never, AgentContext> {
  const waiting = waitingWords(action);
  return defineMcpTool<never, AgentContext>({
    name: action.tool,
    title: action.title,
    description: describeTool(
      action.description,
      waiting.people,
      `${waiting.app} ${action.details}`
    ),
    inputSchema: {
      type: 'object',
      properties: { ...action.properties, request_key: REQUEST_KEY },
      required: [...action.required, 'request_key'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: action.destructive,
      idempotentHint: true,
      openWorldHint: action.openWorld ?? false,
    },
    requiredScopes: [GROUP_SCOPES[action.group]],
    async execute(input, ctx) {
      const given = inputOf(input, [
        ...Object.keys(action.properties),
        'request_key',
      ]);
      const { request_key: key, ...rest } = given;
      if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(key))
        throw new McpToolError(
          'request_key is 1 to 100 letters, digits, - or _.',
          { code: 'invalid_arguments' }
        );
      const actor = agentActor(ctx);
      if (!actor.userId || !actor.clientId)
        throw new McpToolError('Sign in to Levuche again.', {
          code: 'unauthorized',
        });
      const env: ActionEnv = { db: ctx.custom.db, files: ctx.custom.files };
      const store = agentRequests(env.db);

      // The same key: the request it filed, whatever became of it.
      const same = await store.byKey(actor.userId, actor.clientId, key);
      if (same) return requestAnswer(same);

      const prepared = await action.prepare(actor, env, rest);
      const waitingOn = await waitingOnOf(
        action,
        actor,
        env,
        prepared.workspaceId
      );
      // A step someone else approves always asks (file() holds to it too).
      const mode =
        waitingOn === 'you'
          ? await store.mode(actor.userId, action.group)
          : 'ask';
      const filed = await store.file({
        userId: actor.userId,
        clientId: actor.clientId,
        workspaceId: prepared.workspaceId,
        tool: action.tool,
        group: action.group,
        args: prepared.args,
        summary: prepared.summary,
        basis: prepared.basis,
        requestKey: key,
        mode,
        waitingOn,
        launch: action.launch,
        agentName: cleanAgentName(ctx.auth.claims?.client_title),
      });
      if ('error' in filed)
        throw new McpToolError(
          'The creator already has many requests from you waiting. Ask them to look at those in Levuche first.',
          { code: 'rate_limited' }
        );
      const { request } = filed;
      if (!filed.created || request.status !== 'running')
        return requestAnswer(request);
      try {
        const outcome = await action.run(actor, env, prepared.args);
        await store.finish(request.id, 'done', outcome);
        const notice = noticeOfAction(action.tool, prepared.args, outcome);
        if (notice && prepared.workspaceId && ctx.auth.sessionId)
          ctx.custom.tellTeam?.(ctx.auth.sessionId, {
            workspaceId: prepared.workspaceId,
            by: actor.userId,
            notice,
          });
        return {
          request_id: request.id,
          status: 'done',
          summary: request.summary,
          outcome,
        };
      } catch (error) {
        await store.finish(request.id, 'failed', {
          error:
            error instanceof McpToolError ? (error.code ?? 'refused') : 'error',
          message:
            error instanceof McpToolError
              ? error.message
              : 'Something went wrong in Levuche.',
        });
        throw error;
      }
    },
  });
}

/** The agent's way to see what came of a request it made. */
export const getRequest = defineMcpTool<never, AgentContext>({
  name: 'get_request',
  title: 'See what came of a request',
  description: describeTool(
    'Checks whether the creator pressed Confirm or Decline on something this AI app asked for, and whether it worked.',
    'reads',
    'takes the request_id from a tool that may wait for the creator, such as publish_draft or create_site. status is waiting_for_creator, with the confirm_url where the creator answers it, until it is done (with outcome), failed, declined, expired or cancelled, which don’t change again. It doesn’t confirm, cancel or repeat a request: the same call with the same request_key only answers with the same one. Only your own requests.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      request_id: {
        type: 'string',
        description: 'The request_id the tool answered with.',
        pattern: '^[0-9a-f]{32}$',
      },
    },
    required: ['request_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: ['sites:read'],
  async execute(input, ctx) {
    const { request_id: id } = inputOf(input, ['request_id']);
    const actor = agentActor(ctx);
    const request =
      typeof id === 'string'
        ? await agentRequests(ctx.custom.db).get(id, actor.userId)
        : null;
    // Another agent's request is "not found" too.
    if (!request || request.clientId !== actor.clientId)
      throw new McpToolError('No request with that request_id.', {
        code: 'not_found',
      });
    return requestAnswer(request);
  },
});
