/**
 * The HTTP side of "agents never commit selling" (#193, plan D10): a
 * selling write a person makes in the app (Put on sale on the sale card,
 * #189; agreeing to the Seller terms, #187) comes with the dashboard's
 * cookie session and nothing else. A request that carries a bearer token,
 * as an AI agent's call does, is refused with 403 before anything is read,
 * the same refusal records.ts gives an agent Actor (AgentRefused).
 */
import { AgentRefused } from './records.ts';

/** The 403 for a request an agent sent, or null for a person's request. */
export function refuseAgentRequest(request: Request): Response | null {
  if (!request.headers.has('authorization')) return null;
  return Response.json(
    { error: 'agent_refused', message: new AgentRefused().message },
    { status: 403, headers: { 'Cache-Control': 'no-store' } }
  );
}

/** The same refusal in a server action, which throws instead of answering. */
export function refuseAgentHeaders(headers: Pick<Headers, 'has'>): void {
  if (headers.has('authorization')) throw new AgentRefused();
}
