// The MCP server AI agents connect to (docs/AGENTS.md): JSON-RPC on POST,
// and the server card at /mcp/server-card. Answers 503 until the
// deployment has its agent secrets.
import { agentStack, notSetUp } from '@/lib/agent/stack';

export const dynamic = 'force-dynamic';

const route =
  (method: 'GET' | 'POST' | 'DELETE' | 'OPTIONS') =>
  async (request: Request) => {
    const stack = await agentStack();
    return stack ? stack.routes[method](request) : notSetUp();
  };

export const GET = route('GET');
export const POST = route('POST');
export const DELETE = route('DELETE');
export const OPTIONS = route('OPTIONS');
