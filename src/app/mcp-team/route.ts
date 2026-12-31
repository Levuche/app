// The Levuche team's own MCP server (docs/AGENTS.md, "The team's own
// server"): what /mcp serves and the showcase, story and lead tools. Someone
// who isn't on the team is refused as if signed out. Answers 503 until the
// deployment has its agent secrets.
import { notSetUp, teamStack } from '@/lib/agent/stack';

export const dynamic = 'force-dynamic';

const route =
  (method: 'GET' | 'POST' | 'DELETE' | 'OPTIONS') =>
  async (request: Request) => {
    const stack = await teamStack();
    return stack ? stack.routes[method](request) : notSetUp();
  };

export const GET = route('GET');
export const POST = route('POST');
export const DELETE = route('DELETE');
export const OPTIONS = route('OPTIONS');
