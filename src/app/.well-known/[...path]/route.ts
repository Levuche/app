// The sign-in documents agents read before connecting to /mcp
// (docs/AGENTS.md): this server's protected-resource metadata, and
// Buildbase's authorization-server metadata served from the app's address.
// Nothing else under /.well-known is answered.
import { agentStack } from '@/lib/agent/stack';

export const dynamic = 'force-dynamic';

const SERVED = [
  /^\/\.well-known\/oauth-protected-resource(\/.*)?$/,
  /^\/\.well-known\/oauth-authorization-server(\/.*)?$/,
  /^\/\.well-known\/openid-configuration$/,
];

const notFound = () =>
  Response.json(
    { error: 'not_found' },
    { status: 404, headers: { 'Cache-Control': 'no-store' } }
  );

async function serve(request: Request) {
  const { pathname } = new URL(request.url);
  if (!SERVED.some((path) => path.test(pathname))) return notFound();
  const stack = await agentStack();
  return stack ? stack.serveAgentPath(request) : notFound();
}

export const GET = serve;
export const OPTIONS = serve;
