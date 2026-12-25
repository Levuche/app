// The app's MCP server for AI agents, at /mcp (docs/AGENTS.md), built with
// Buildbase's agent kit. Buildbase signs the creator in and asks their
// consent; the app mints the agent's token (api/agent/token) and checks it
// here on every call. Built once per Worker isolate, from the Worker's
// secrets, since they aren't known at build time.
import {
  buildbaseAuth,
  createAgentStack,
  McpToolError,
  type AgentStack,
} from '@buildbase/sdk/mcp';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { buildbase } from '@/lib/buildbase-config';
import { appUrl } from '@/lib/site';
import { agentSkill } from '@/lib/agent-discovery';
import { agentCallsUsedUp, creatorAgentCallsUsedUp } from '@/lib/limiters';
import { database, fileBucket, fontQueue } from '@/lib/sites';
import { agentRevocations } from './revocations';
import { agentTools, BUILTIN_TOOLS, MCP_PATH, MCP_SERVER } from './catalog';
import { compactAnswers } from './compact-answers';
import { GROUP_SCOPES } from './held';
import { agentPrompts, LEVUCHE_INSTRUCTIONS } from './prompts';
import { type AgentContext, SCOPES } from './tools';

export { MCP_PATH };

interface AgentSecrets {
  /** Signs agents' tokens and seals the Buildbase session inside them. */
  SYSTEM_SECRET?: string;
  /** The Levuche agent client's secret in the Buildbase console. */
  BUILDBASE_AGENT_CLIENT_SECRET?: string;
}

/** The agent secrets, from the Worker's secrets or, off-Worker, the env. */
export async function agentSecrets() {
  let env: AgentSecrets = {};
  try {
    env = (await getCloudflareContext({ async: true })).env as AgentSecrets;
  } catch {
    // Not on a Worker (next start in tests): read process.env below.
  }
  const read = (name: keyof AgentSecrets) =>
    (env[name] ?? process.env[name])?.trim() || undefined;
  return {
    systemSecret: read('SYSTEM_SECRET'),
    clientSecret: read('BUILDBASE_AGENT_CLIENT_SECRET'),
  };
}

let built: { secret: string; stack: AgentStack } | undefined;

/** The agent stack, or null when this deployment has no agent secrets yet. */
export async function agentStack(): Promise<AgentStack | null> {
  const { systemSecret } = await agentSecrets();
  if (!systemSecret || !buildbase.orgId) return null;
  if (built?.secret === systemSecret) return built.stack;

  const endpoint = `${appUrl}${MCP_PATH}`;
  const verifier = buildbaseAuth({
    secret: systemSecret,
    resource: endpoint,
    resourceMetadataUrl: `${appUrl}/.well-known/oauth-protected-resource${MCP_PATH}`,
    requireAudience: true,
  });

  const stack = createAgentStack({
    serverUrl: buildbase.serverUrl,
    orgId: buildbase.orgId,
    environment: buildbase.environment,
    siteUrl: appUrl,
    secret: systemSecret,
    site: { name: 'Levuche', description: MCP_SERVER.description },
    // The discovery documents under /.well-known (docs/AGENTS.md): no A2A
    // card or personal-agent manifest, as the app has no agent of its own.
    // llms.txt is the app's own route; agent.json and the Link header name
    // it. The agent skill (src/lib/agent-discovery.ts) is listed in
    // /.well-known/agent-skills/.
    discovery: {
      a2aCard: false,
      personalAgent: false,
      llmsTxtServed: true,
      skills: [agentSkill({ appUrl })],
    },
    mcp: {
      path: MCP_PATH,
      serverInfo: { name: MCP_SERVER.name, version: MCP_SERVER.version },
      // catalog.ts lists them, so GET /api/agent/tools shows the same.
      tools: agentTools.map(compactAnswers),
      builtinTools: { include: [...BUILTIN_TOOLS] },
      scopes: [
        SCOPES.read,
        SCOPES.edit,
        GROUP_SCOPES.live,
        GROUP_SCOPES.manage,
        GROUP_SCOPES.delete,
        GROUP_SCOPES.team,
        GROUP_SCOPES.billing,
      ],
      auth: {
        resourceMetadataUrl: verifier.resourceMetadataUrl,
        // A tool needing a permission the agent wasn't given stays listed,
        // and calling it asks the creator for that permission.
        stepUp: true,
        // A first sign-in asks to read and change drafts, for the live
        // group (short links, publishing, policies) and for the manage group
        // (new pages, addresses, preview links), whose every step still
        // waits for the creator's Confirm unless they chose Allow (owner,
        // 10 and 12 Dec 2026, app#742: claude.ai's connector never follows
        // the step-up, so those tools were out of reach there). Delete,
        // team and billing are asked for the first time a call needs them.
        challengeScope: [
          SCOPES.read,
          SCOPES.edit,
          GROUP_SCOPES.live,
          GROUP_SCOPES.manage,
        ],
        async verify(token, request) {
          const auth = await verifier.verify(token, request);
          if (!auth?.userId || !auth.sessionId) return null;
          // Every token names its agent and when it was minted, so a
          // disconnect can always end it; one that doesn't is refused.
          const clientId = auth.claims?.client_id;
          const issuedAt = auth.claims?.iat;
          if (typeof clientId !== 'string' || !clientId) return null;
          if (typeof issuedAt !== 'number') return null;
          if (
            await agentRevocations(await database()).ended(
              auth.userId,
              clientId,
              issuedAt
            )
          )
            return null;
          return auth;
        },
      },
      handler: {
        instructions: LEVUCHE_INSTRUCTIONS,
        prompts: agentPrompts,
        context: async (): Promise<AgentContext> => ({
          db: await database(),
          files: await fileBucket().catch(() => undefined),
          fontQueue: await fontQueue().catch(() => null),
        }),
        // AGENT_LIMITER: calls a minute per creator and agent, so one agent
        // in a loop can't wear the app down; AGENT_USER_LIMITER: the same
        // for all of a creator's agents together, so several at once can't
        // multiply it. Off the Worker, no limit.
        rateLimit: async (auth) => {
          const clientId = auth?.claims?.client_id;
          if (!auth?.userId) return true;
          const [agent, creator] = await Promise.all([
            agentCallsUsedUp(
              `${auth.userId}:${typeof clientId === 'string' ? clientId : ''}`
            ),
            creatorAgentCallsUsedUp(auth.userId),
          ]);
          return agent || creator ? { ok: false, retryAfter: 60 } : true;
        },
        // The agent sees a tool's own message; anything else (a database
        // or Buildbase error) stays in the logs.
        formatToolError: (error) =>
          error instanceof McpToolError
            ? error.message
            : 'Something went wrong in Levuche. Try again in a moment.',
        onError: (error, { method, tool }) => {
          console.error(
            JSON.stringify({
              message: 'Agent call failed',
              method,
              tool,
              error: error.message,
            })
          );
        },
        onToolCall: (event) => {
          console.log(
            JSON.stringify({
              message: 'Agent tool call',
              tool: event.tool,
              outcome: event.outcome,
              durationMs: event.durationMs,
              clientId: event.clientId,
              errorCode: event.errorCode,
            })
          );
        },
      },
    },
  });
  built = { secret: systemSecret, stack };
  return stack;
}

/** The answer while agents aren't set up on this deployment. */
export const notSetUp = () =>
  Response.json(
    { error: 'not_available', message: 'Agents are not set up here yet.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } }
  );
