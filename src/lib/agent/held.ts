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
import { ACTIONS, type Action, WHO_CAN } from '../permissions.ts';
import { appUrl } from '../site.ts';
import {
  type AgentGroup,
  agentRequests,
  type AgentRequest,
} from './requests.ts';
import { type AgentContext, agentActor, inputOf } from './tools.ts';

/** What an action may use besides Buildbase. */
export interface ActionEnv {
  db: D1Database;
  files?: FileBucket;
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
  description: string;
  /** The tool's own arguments; request_key is added by heldTool. */
  properties: Record<string, unknown>;
  required: string[];
  destructive: boolean;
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

/** The scope each group needs; buying and the team have their own. */
export const GROUP_SCOPES: Record<AgentGroup, string> = {
  live: 'sites:live',
  manage: 'sites:manage',
  delete: 'sites:delete',
  team: 'sites:team',
  billing: 'sites:billing',
};

/**
 * A site the actor may reach, or the refusal: `not_found` for one that
 * isn't theirs, `forbidden` when `allow` names an action (permissions.ts)
 * their permissions don't cover. Never a role name: the same list as the
 * dashboard.
 */
export async function actorSite(
  actor: Actor,
  db: D1Database,
  siteId: unknown,
  need: { allow?: Action; allowDeleted?: boolean } = {}
) {
  if (typeof siteId !== 'string')
    throw new McpToolError('site_id is text, from list_sites.', {
      code: 'invalid_arguments',
    });
  const access = await siteAccess(actor, db, siteId, {
    allowDeleted: need.allowDeleted,
  });
  if (!access.ok)
    throw new McpToolError(
      access.reason === 'deleted'
        ? 'That site was deleted. The creator can bring it back in Levuche.'
        : 'No site with that site_id. Call list_sites for the ones you can use.',
      { code: 'not_found' }
    );
  if (need.allow && !access.may(ACTIONS[need.allow]))
    throw new McpToolError(refusal(need.allow), { code: 'forbidden' });
  return access;
}

/** The refusal an agent passes on, about the creator it acts for. */
export function refusal(action: Action) {
  return `The creator's role on this page doesn't allow that. ${WHO_CAN[action]}`;
}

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

/** A request as the agent sees it. */
export function requestAnswer(request: AgentRequest) {
  const base = {
    request_id: request.id,
    status: request.status,
    summary: request.summary,
  };
  if (request.status === 'pending')
    return {
      ...base,
      status: 'waiting_for_creator',
      confirm_url: confirmUrl(request.id),
      expires_at: request.expiresAt,
      next: 'Give the creator confirm_url and ask them to look it over and confirm it in Levuche. Nothing happens until they do. Call get_request with request_id to see what came of it.',
    };
  return { ...base, outcome: request.outcome };
}

const REQUEST_KEY = {
  type: 'string',
  description:
    'Your own id for this request (1 to 100 letters, digits, - or _). Sending the same key again answers with the same request, never a second one.',
  pattern: '^[A-Za-z0-9_-]{1,100}$',
} as const;

/** The agent's tool for an action: run at once or ask the creator. */
export function heldTool(
  action: HeldAction
): McpToolDefinition<never, AgentContext> {
  return defineMcpTool<never, AgentContext>({
    name: action.tool,
    title: action.title,
    description: `${action.description} Only when the creator asked for it. Depending on the creator's choice in Levuche, it happens at once (status done) or waits for them to confirm (status waiting_for_creator, with confirm_url to give them).`,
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
      openWorldHint: false,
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
      const mode = await store.mode(actor.userId, action.group);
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
  description:
    'What came of a request you made with a tool that may wait for the creator: waiting_for_creator (with confirm_url), done (with outcome), failed, declined, expired or cancelled. Only your own requests.',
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
