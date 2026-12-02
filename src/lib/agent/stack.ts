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
import { agentCallsUsedUp } from '@/lib/limiters';
import { database, fileBucket } from '@/lib/sites';
import { agentRevocations } from './revocations';
import { designTools } from './design-tools';
import { draftTools } from './draft-tools';
import { uploadPicture } from './picture-tool';
import { policyTools } from './policy-tools';
import { agentPrompts } from './prompts';
import { publishSite } from './publish-tool';
import { type AgentContext, readTools, SCOPES } from './tools';

/** Where the MCP server answers. */
export const MCP_PATH = '/mcp';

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
    site: {
      name: 'Levuche',
      description:
        'Build and edit your Levuche creator page. Changes stay in your draft until you press Publish in Levuche.',
    },
    discovery: { a2aCard: false, personalAgent: false },
    mcp: {
      path: MCP_PATH,
      serverInfo: { name: 'levuche', version: '0.1.0' },
      tools: [
        ...readTools,
        ...draftTools,
        ...designTools,
        ...policyTools,
        uploadPicture,
        publishSite,
      ],
      // Only the creator's own profile from Buildbase's built-in tools:
      // the rest act on workspaces and billing outside the app's rules.
      builtinTools: { include: ['get_user_profile'] },
      scopes: [SCOPES.read, SCOPES.edit],
      auth: {
        resourceMetadataUrl: verifier.resourceMetadataUrl,
        // A tool needing a permission the agent wasn't given stays listed,
        // and calling it asks the creator for that permission.
        stepUp: true,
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
        prompts: agentPrompts,
        context: async (): Promise<AgentContext> => ({
          db: await database(),
          files: await fileBucket().catch(() => undefined),
        }),
        // AGENT_LIMITER: calls a minute per creator and agent, so one agent
        // in a loop can't wear the app down. Off the Worker, no limit.
        rateLimit: async (auth) => {
          const clientId = auth?.claims?.client_id;
          if (!auth?.userId) return true;
          return (await agentCallsUsedUp(
            `${auth.userId}:${typeof clientId === 'string' ? clientId : ''}`
          ))
            ? { ok: false, retryAfter: 60 }
            : true;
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
