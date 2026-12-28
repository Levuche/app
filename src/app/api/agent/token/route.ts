// Buildbase calls this when a creator lets an AI agent in, and on every
// refresh (docs/AGENTS.md): it proves the call is Buildbase's with the
// Levuche agent client's secret, and the app answers with the agent's
// token for /mcp, sealing the creator's Buildbase session inside it.
import { handleAppTokenRequest } from '@buildbase/sdk';
import { mintAgentToken } from '@buildbase/sdk/mcp';
import { isAgentId } from '@/lib/agent/revocations';
import { cleanAgentName } from '@/lib/agent/routing';
import { agentSecrets, notSetUp } from '@/lib/agent/stack';
import { GUEST_WORDS, isGuestGrant } from '@/lib/guest';

export const dynamic = 'force-dynamic';

/** An agent's token lasts an hour; the agent refreshes it through Buildbase. */
const TOKEN_SECONDS = 3600;

export async function POST(request: Request) {
  const { systemSecret, clientSecret } = await agentSecrets();
  if (!systemSecret || !clientSecret) return notSetUp();
  let refused = false;
  let guest = false;
  const result = await handleAppTokenRequest({
    authorization: request.headers.get('authorization'),
    clientSecret,
    mintToken: async (claims) => {
      // A blocked creator gets no token. Nor does a grant without a
      // Buildbase session to act as: this also keeps Buildbase's revoke
      // calls, signed with the same secret, from minting one here. And
      // every token must name its agent, so a disconnect can end it.
      // A guest saves their page with an email before an agent works on
      // it (#1108): the agent would act for an account that may vanish.
      if (isGuestGrant(claims)) {
        refused = true;
        guest = true;
        return { token: '', message: 'refused' };
      }
      if (
        claims.blocked ||
        typeof claims.sessionId !== 'string' ||
        !claims.sessionId ||
        !isAgentId(claims.clientId)
      ) {
        refused = true;
        return { token: '', message: 'refused' };
      }
      // The agent's own name (Buildbase's client title), so a waiting
      // request can say which agent asked (#786). Shown as the agent's
      // words, never trusted for anything else.
      const title = cleanAgentName(claims.clientTitle);
      return mintAgentToken({
        claims,
        secret: systemSecret,
        expiresInSec: TOKEN_SECONDS,
        ...(title ? { extraClaims: { client_title: title } } : {}),
      });
    },
  });
  if (refused)
    return Response.json(
      {
        success: false,
        token: '',
        message: guest
          ? GUEST_WORDS.agents
          : 'This account cannot connect an AI assistant.',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  return Response.json(result.body, {
    status: result.status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
