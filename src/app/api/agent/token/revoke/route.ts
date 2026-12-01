// Buildbase calls this when a creator disconnects an AI agent, or the
// grant ends another way (docs/AGENTS.md). The app notes it, and the
// agent's tokens minted before now are refused at /mcp from then on.
import { handleAppRevokeRequest } from '@buildbase/sdk';
import { agentRevocations, isAgentId } from '@/lib/agent/revocations';
import { agentSecrets, notSetUp } from '@/lib/agent/stack';
import { database } from '@/lib/sites';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { clientSecret } = await agentSecrets();
  if (!clientSecret) return notSetUp();
  let malformed = false;
  const result = await handleAppRevokeRequest({
    authorization: request.headers.get('authorization'),
    clientSecret,
    onRevoke: async ({ userId, clientId, reason }) => {
      if (typeof userId !== 'string' || !userId || !isAgentId(clientId)) {
        malformed = true;
        return;
      }
      await agentRevocations(await database()).record({
        userId,
        clientId,
        reason,
      });
    },
  });
  if (malformed)
    return Response.json(
      { success: false, message: 'userId and clientId are required.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  return Response.json(result.body, {
    status: result.status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
