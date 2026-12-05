import { authMd, textResponse } from '@/lib/agent-discovery';
import { agentStack, notSetUp } from '@/lib/agent/stack';
import { discoverySite } from '@/lib/discovery-site';

export const dynamic = 'force-dynamic';

/**
 * auth.md: how an agent signs in to /mcp (docs/AGENTS.md). Like /mcp, it
 * answers only once the deployment has its agent secrets.
 */
export async function GET() {
  if (!(await agentStack())) return notSetUp();
  return textResponse(authMd(discoverySite), 'text/markdown; charset=utf-8');
}
