// Agents a creator has disconnected (migration 0011). Agent tokens are
// signed, not stored, so ending one means noting when its grant ended and
// refusing any token minted before then. Not site data, so it doesn't go
// through siteStore; it holds only Buildbase ids.
import type { D1Database } from '@cloudflare/workers-types';

/** An agent's client id as the app keeps it: 1 to 2000 characters. */
export const isAgentId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 2000;

/** Buildbase's reason, kept short; 'unknown' when it sent none. */
export const revokeReason = (value: unknown) =>
  typeof value === 'string' && value.trim()
    ? value.trim().slice(0, 100)
    : 'unknown';

export interface AgentRevocation {
  userId: string;
  clientId: string;
  reason: unknown;
}

export function agentRevocations(db: D1Database) {
  return {
    /** Notes that this person's grant to this agent ended now. */
    async record(
      { userId, clientId, reason }: AgentRevocation,
      at = new Date()
    ) {
      await db
        .prepare(
          `INSERT INTO agent_revocations (user_id, client_id, reason, revoked_at)
           VALUES (?1, ?2, ?3, ?4)
           ON CONFLICT (user_id, client_id) DO UPDATE
           SET reason = excluded.reason, revoked_at = excluded.revoked_at`
        )
        .bind(userId, clientId, revokeReason(reason), at.toISOString())
        .run();
    },

    /**
     * Whether a token issued at `issuedAt` (seconds, the token's `iat`) for
     * this person and agent was minted before their grant ended. A token
     * from the same second as the end counts as before, to be safe.
     */
    async ended(userId: string, clientId: string, issuedAt: number) {
      const row = await db
        .prepare(
          'SELECT revoked_at AS revokedAt FROM agent_revocations WHERE user_id = ?1 AND client_id = ?2'
        )
        .bind(userId, clientId)
        .first<{ revokedAt: string }>();
      if (!row) return false;
      return issuedAt <= Math.floor(Date.parse(row.revokedAt) / 1000);
    },
  };
}
