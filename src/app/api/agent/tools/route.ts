// The public list of what AI agents can do at /mcp (docs/AGENTS.md): every
// tool, what it does, whether it changes anything, the permission it needs
// and the arguments it takes, and the prompts. levuche.com/agents/tools
// shows it. It holds nothing about any creator, so anyone may read it,
// from any site, without signing in.
import { agentToolCatalog, MCP_PATH } from '@/lib/agent/catalog';
import { appUrl } from '@/lib/site';

export const dynamic = 'force-static';

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=300, s-maxage=3600',
};

export function GET() {
  return Response.json(agentToolCatalog(`${appUrl}${MCP_PATH}`), {
    headers: HEADERS,
  });
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { ...HEADERS, 'Access-Control-Allow-Methods': 'GET' },
  });
}
