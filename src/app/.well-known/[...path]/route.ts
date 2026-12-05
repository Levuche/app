// The documents agents read before connecting to /mcp (docs/AGENTS.md):
// this server's protected-resource metadata, Buildbase's
// authorization-server metadata served from the app's address, and the
// discovery documents the agent stack builds (agent.json, the MCP server
// card, the AI and API catalogs, the agent skills). security.txt is the
// app's own and answers whether or not agents are set up. Nothing else
// under /.well-known is answered.
import { securityText, textResponse } from '@/lib/agent-discovery';
import { agentStack } from '@/lib/agent/stack';
import { appUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';

const SERVED = [
  /^\/\.well-known\/oauth-protected-resource(\/.*)?$/,
  /^\/\.well-known\/oauth-authorization-server(\/.*)?$/,
  /^\/\.well-known\/openid-configuration$/,
  /^\/\.well-known\/agent\.json$/,
  /^\/\.well-known\/mcp\/server-card\.json$/,
  /^\/\.well-known\/mcp\.json$/,
  /^\/\.well-known\/ai-catalog\.json$/,
  /^\/\.well-known\/api-catalog$/,
  /^\/\.well-known\/agent-skills\/index\.json$/,
  /^\/\.well-known\/agent-skills\/[a-z0-9-]+\/SKILL\.md$/,
];

const notFound = () =>
  Response.json(
    { error: 'not_found' },
    { status: 404, headers: { 'Cache-Control': 'no-store' } }
  );

async function serve(request: Request) {
  const { pathname } = new URL(request.url);
  if (pathname === '/.well-known/security.txt' && request.method === 'GET') {
    return textResponse(
      securityText({ appUrl }),
      'text/plain; charset=utf-8',
      'public, max-age=86400'
    );
  }
  if (!SERVED.some((path) => path.test(pathname))) return notFound();
  const stack = await agentStack();
  return stack ? stack.serveAgentPath(request) : notFound();
}

export const GET = serve;
export const OPTIONS = serve;
