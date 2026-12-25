import { createHash } from 'node:crypto';
import { mintAgentToken } from '@buildbase/sdk/mcp';
import { type APIRequestContext, expect } from '@playwright/test';
import { APP } from './live-page';

// One call to the app's /mcp as the agent of the creator behind a stand-in
// session, for specs that only need it done. e2e/agent.spec.ts tests the
// calls themselves.

const ENDPOINT = `${APP}/mcp`;
// The test signing secret, as in e2e/e2e.env.
const SECRET = 'e2e-agent-signing-secret-not-a-real-one-0000000000';

export async function agentTool(
  request: APIRequestContext,
  session: string,
  name: string,
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { token } = await mintAgentToken({
    claims: {
      id: createHash('sha256').update(session).digest('hex').slice(0, 24),
      email: 'creator@example.com',
      clientId: 'e2e-agent',
      scope: ['sites:read', 'sites:edit'],
      resource: [ENDPOINT],
      sessionId: session,
    },
    secret: SECRET,
  });
  const answer = await request.post(ENDPOINT, {
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-11-25',
      Authorization: `Bearer ${token}`,
    },
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    },
  });
  const { result } = await answer.json();
  expect(result?.isError ?? !result, JSON.stringify(result?.content)).toBe(
    false
  );
  return result.structuredContent;
}
