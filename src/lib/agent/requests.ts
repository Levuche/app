// What AI agents asked to do beyond the draft, and each creator's choice of
// whether an agent asks first or acts at once (migration 0016, docs/AGENTS.md).
// Not site data, so it doesn't go through siteStore. A request belongs to
// the creator whose agent made it: nobody else can read, confirm or decline
// it, and the same answer (nothing) comes back for a request that isn't
// theirs as for one that doesn't exist.
import type { D1Database } from '@cloudflare/workers-types';
import {
  cleanAgentName,
  isOutside,
  isWaitingOn,
  type Outside,
  requestHours,
  type WaitingOn,
} from './routing.ts';

export { REQUEST_HOURS, SELLING_REQUEST_HOURS } from './routing.ts';

/** The kinds of action an agent can ask for, each with its own permission. */
export const AGENT_GROUPS = [
  'live',
  'manage',
  'delete',
  'team',
  'billing',
  'selling',
] as const;
export type AgentGroup = (typeof AGENT_GROUPS)[number];

/**
 * Groups the creator may let agents act in without asking. Buying and
 * selling never: their steps always ask (#786).
 */
export const SETTABLE_GROUPS = ['live', 'manage', 'delete', 'team'] as const;
export type SettableGroup = (typeof SETTABLE_GROUPS)[number];

export type AgentMode = 'ask' | 'allow';

export const isSettableGroup = (value: unknown): value is SettableGroup =>
  (SETTABLE_GROUPS as readonly unknown[]).includes(value);

export type RequestStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'declined'
  | 'expired'
  | 'cancelled';

// How long a confirm link stays open: REQUEST_HOURS, and
// SELLING_REQUEST_HOURS for selling and launch requests (routing.ts).
/** Open requests one agent may have waiting for one creator. */
export const MAX_WAITING = 20;
/** Days a request is kept after it's made, as the record of agents' work. */
export const KEEP_REQUEST_DAYS = 30;

export interface AgentRequest {
  id: string;
  userId: string;
  clientId: string;
  workspaceId: string | null;
  tool: string;
  group: AgentGroup;
  args: Record<string, unknown>;
  summary: string;
  basis: Record<string, unknown>;
  requestKey: string;
  mode: AgentMode;
  /** 'expired' once a pending request is past expiresAt, read or not. */
  status: RequestStatus;
  outcome: Record<string, unknown> | null;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
  /** Who may confirm it (routing.ts). */
  waitingOn: WaitingOn;
  /** Confirmed, and waiting on Stripe or Buildbase to finish their part. */
  waitingOutside: Outside | null;
  /** The agent's own name from its sign-in, when it gave one. */
  agentName: string | null;
  /** Who confirmed or declined it. */
  decidedBy: string | null;
}

interface Row {
  id: string;
  user_id: string;
  client_id: string;
  workspace_id: string | null;
  tool: string;
  grp: AgentGroup;
  args: string;
  summary: string;
  basis: string;
  request_key: string;
  mode: AgentMode;
  status: RequestStatus;
  outcome: string | null;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  waiting_on: string | null;
  waiting_outside: string | null;
  agent_name: string | null;
  decided_by: string | null;
}

const parse = (text: string | null): Record<string, unknown> | null => {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};

const fromRow = (row: Row, now: Date): AgentRequest => ({
  id: row.id,
  userId: row.user_id,
  clientId: row.client_id,
  workspaceId: row.workspace_id,
  tool: row.tool,
  group: row.grp,
  args: parse(row.args) ?? {},
  summary: row.summary,
  basis: parse(row.basis) ?? {},
  requestKey: row.request_key,
  mode: row.mode,
  status:
    row.status === 'pending' && Date.parse(row.expires_at) <= now.getTime()
      ? 'expired'
      : row.status,
  outcome: parse(row.outcome),
  createdAt: row.created_at,
  expiresAt: row.expires_at,
  decidedAt: row.decided_at,
  waitingOn: isWaitingOn(row.waiting_on) ? row.waiting_on : 'you',
  waitingOutside: isOutside(row.waiting_outside) ? row.waiting_outside : null,
  agentName: row.agent_name,
  decidedBy: row.decided_by,
});

/** A new request's id: 128 random bits, as hex. */
export function newRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    ''
  );
}

export const isRequestId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);

export interface NewRequest {
  userId: string;
  clientId: string;
  workspaceId: string | null;
  tool: string;
  group: AgentGroup;
  args: Record<string, unknown>;
  summary: string;
  basis?: Record<string, unknown>;
  requestKey: string;
  mode: AgentMode;
  /** Who may confirm it; the creator who asked unless said (routing.ts). */
  waitingOn?: WaitingOn;
  /** A launch request waits as long as a selling one. */
  launch?: boolean;
  /** The agent's own name from its sign-in. */
  agentName?: string | null;
}

export type FileResult =
  { request: AgentRequest; created: boolean } | { error: 'too-many' };

export function agentRequests(db: D1Database) {
  return {
    /** The creator's choice for a group. Buying always asks. */
    async mode(userId: string, group: AgentGroup): Promise<AgentMode> {
      if (!isSettableGroup(group)) return 'ask';
      const row = await db
        .prepare(
          'SELECT mode FROM agent_settings WHERE user_id = ?1 AND grp = ?2'
        )
        .bind(userId, group)
        .first<{ mode: AgentMode }>();
      return row?.mode === 'allow' ? 'allow' : 'ask';
    },

    /** Every group's choice, "ask" where none was made. */
    async settings(userId: string): Promise<Record<AgentGroup, AgentMode>> {
      const { results } = await db
        .prepare('SELECT grp, mode FROM agent_settings WHERE user_id = ?1')
        .bind(userId)
        .all<{ grp: SettableGroup; mode: AgentMode }>();
      const settings = Object.fromEntries(
        AGENT_GROUPS.map((group) => [group, 'ask'])
      ) as Record<AgentGroup, AgentMode>;
      for (const row of results)
        if (isSettableGroup(row.grp) && row.mode === 'allow')
          settings[row.grp] = 'allow';
      return settings;
    },

    /** Saves the creator's choice for a group. */
    async setMode(userId: string, group: SettableGroup, mode: AgentMode) {
      if (!isSettableGroup(group) || (mode !== 'ask' && mode !== 'allow'))
        return false;
      await db
        .prepare(
          `INSERT INTO agent_settings (user_id, grp, mode, updated_at)
           VALUES (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
           ON CONFLICT (user_id, grp) DO UPDATE
           SET mode = excluded.mode, updated_at = excluded.updated_at`
        )
        .bind(userId, group, mode)
        .run();
      return true;
    },

    /**
     * Files a request: waiting for the creator ("ask") or running now
     * ("allow"). The same request key from the same agent answers with the
     * request it filed before, whatever it is now.
     */
    async file(input: NewRequest, now = new Date()): Promise<FileResult> {
      const before = await db
        .prepare(
          'SELECT * FROM agent_requests WHERE user_id = ?1 AND client_id = ?2 AND request_key = ?3'
        )
        .bind(input.userId, input.clientId, input.requestKey)
        .first<Row>();
      if (before) return { request: fromRow(before, now), created: false };
      if (input.mode === 'ask') {
        const waiting = await db
          .prepare(
            `SELECT count(*) AS n FROM agent_requests
             WHERE user_id = ?1 AND client_id = ?2 AND status = 'pending'
               AND expires_at > ?3`
          )
          .bind(input.userId, input.clientId, now.toISOString())
          .first<{ n: number }>();
        if ((waiting?.n ?? 0) >= MAX_WAITING) return { error: 'too-many' };
      }
      const id = newRequestId();
      const waitingOn = isWaitingOn(input.waitingOn) ? input.waitingOn : 'you';
      // A step only someone else may approve is never run at once.
      const mode = waitingOn === 'you' ? input.mode : 'ask';
      const expiresAt = new Date(
        now.getTime() + requestHours(input) * 3600_000
      ).toISOString();
      await db
        .prepare(
          `INSERT INTO agent_requests
             (id, user_id, client_id, workspace_id, tool, grp, args, summary,
              basis, request_key, mode, status, created_at, expires_at,
              waiting_on, agent_name)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                   ?15, ?16)
           ON CONFLICT (user_id, client_id, request_key) DO NOTHING`
        )
        .bind(
          id,
          input.userId,
          input.clientId,
          input.workspaceId,
          input.tool,
          input.group,
          JSON.stringify(input.args),
          input.summary.slice(0, 2000),
          JSON.stringify(input.basis ?? {}),
          input.requestKey,
          mode,
          mode === 'ask' ? 'pending' : 'running',
          now.toISOString(),
          expiresAt,
          waitingOn,
          cleanAgentName(input.agentName)
        )
        .run();
      // Another call with the same key may have filed it first: answer
      // with whichever is kept.
      const kept = await db
        .prepare(
          'SELECT * FROM agent_requests WHERE user_id = ?1 AND client_id = ?2 AND request_key = ?3'
        )
        .bind(input.userId, input.clientId, input.requestKey)
        .first<Row>();
      if (!kept) throw new Error('The request was not kept.');
      return { request: fromRow(kept, now), created: kept.id === id };
    },

    /** The request this agent filed under this key, if any. */
    async byKey(
      userId: string,
      clientId: string,
      requestKey: string,
      now = new Date()
    ) {
      const row = await db
        .prepare(
          'SELECT * FROM agent_requests WHERE user_id = ?1 AND client_id = ?2 AND request_key = ?3'
        )
        .bind(userId, clientId, requestKey)
        .first<Row>();
      return row ? fromRow(row, now) : null;
    },

    /** A request, only to the creator whose agent made it. */
    async get(id: string, userId: string, now = new Date()) {
      if (!isRequestId(id)) return null;
      const row = await db
        .prepare('SELECT * FROM agent_requests WHERE id = ?1 AND user_id = ?2')
        .bind(id, userId)
        .first<Row>();
      return row ? fromRow(row, now) : null;
    },

    /**
     * Any request by its id, whoever asked: only for a page's approvers,
     * after routing.ts's maySee says this person may see it.
     */
    async find(id: string, now = new Date()) {
      if (!isRequestId(id)) return null;
      const row = await db
        .prepare('SELECT * FROM agent_requests WHERE id = ?1')
        .bind(id)
        .first<Row>();
      return row ? fromRow(row, now) : null;
    },

    /**
     * These pages' requests still waiting, newest first, whoever asked: the
     * caller keeps only those routing.ts's maySee lets this person see.
     */
    async waitingOn(workspaceIds: readonly string[], now = new Date()) {
      const ids = workspaceIds.filter((id) => /^[0-9a-f]{24}$/.test(id));
      if (!ids.length) return [];
      const { results } = await db
        .prepare(
          `SELECT * FROM agent_requests
           WHERE status = 'pending' AND expires_at > ?1
             AND workspace_id IN (SELECT value FROM json_each(?2))
           ORDER BY created_at DESC LIMIT 200`
        )
        .bind(now.toISOString(), JSON.stringify(ids))
        .all<Row>();
      return results.map((row) => fromRow(row, now));
    },

    /** The creator's requests still waiting for them, newest first. */
    async waiting(userId: string, now = new Date()) {
      const { results } = await db
        .prepare(
          `SELECT * FROM agent_requests
           WHERE user_id = ?1 AND status = 'pending' AND expires_at > ?2
           ORDER BY created_at DESC LIMIT 100`
        )
        .bind(userId, now.toISOString())
        .all<Row>();
      return results.map((row) => fromRow(row, now));
    },

    /** What agents asked for and did lately, newest first. */
    async recent(userId: string, limit = 50, now = new Date()) {
      const { results } = await db
        .prepare(
          `SELECT * FROM agent_requests WHERE user_id = ?1
           ORDER BY created_at DESC LIMIT ?2`
        )
        .bind(userId, Math.min(Math.max(limit, 1), 200))
        .all<Row>();
      return results.map((row) => fromRow(row, now));
    },

    /**
     * Takes a waiting request to run it, once: true only for the one call
     * that moved it from pending, before it expired. `by` is who confirmed:
     * the creator who asked, or, for a request that waits on the owner or
     * an admin, the approver the caller checked with routing.ts.
     */
    async claim(id: string, by: string, now = new Date()) {
      const { meta } = await db
        .prepare(
          `UPDATE agent_requests
           SET status = 'running', decided_at = ?3, decided_by = ?2
           WHERE id = ?1 AND status = 'pending' AND expires_at > ?3
             AND (user_id = ?2 OR waiting_on != 'you')`
        )
        .bind(id, by, now.toISOString())
        .run();
      return (meta.changes ?? 0) === 1;
    },

    /** Notes what came of a running request. */
    async finish(
      id: string,
      status: 'done' | 'failed',
      outcome: Record<string, unknown>,
      now = new Date()
    ) {
      // An action that leaves a step to Stripe or Buildbase says so as
      // `waiting_on` in its outcome (outsideOf).
      const outside = status === 'done' ? outsideOf(outcome) : null;
      await db
        .prepare(
          `UPDATE agent_requests
           SET status = ?2, outcome = ?3, decided_at = coalesce(decided_at, ?4),
             waiting_outside = ?5
           WHERE id = ?1 AND status = 'running'`
        )
        .bind(
          id,
          status,
          JSON.stringify(outcome).slice(0, 4000),
          now.toISOString(),
          outside
        )
        .run();
    },

    /**
     * Someone said no: the creator who asked, or, for a request that waits
     * on the owner or an admin, an approver the caller checked with
     * routing.ts. True when it was still waiting.
     */
    async decline(id: string, by: string, now = new Date()) {
      const { meta } = await db
        .prepare(
          `UPDATE agent_requests
           SET status = 'declined', decided_at = ?3, decided_by = ?2
           WHERE id = ?1 AND status = 'pending'
             AND (user_id = ?2 OR waiting_on != 'you')`
        )
        .bind(id, by, now.toISOString())
        .run();
      return (meta.changes ?? 0) === 1;
    },

    /** The creator disconnected this agent: its waiting requests end. */
    async cancelAgent(userId: string, clientId: string, now = new Date()) {
      await db
        .prepare(
          `UPDATE agent_requests SET status = 'cancelled', decided_at = ?3
           WHERE user_id = ?1 AND client_id = ?2 AND status = 'pending'`
        )
        .bind(userId, clientId, now.toISOString())
        .run();
    },

    /** Removes requests made longer ago than KEEP_REQUEST_DAYS. */
    async purge(now = new Date()) {
      const before = new Date(
        now.getTime() - KEEP_REQUEST_DAYS * 86_400_000
      ).toISOString();
      await db
        .prepare(
          `DELETE FROM agent_requests WHERE id IN (
             SELECT id FROM agent_requests WHERE created_at < ?1 LIMIT 500)`
        )
        .bind(before)
        .run();
    },
  };
}

/**
 * The outside step a done action's outcome says it waits on (`waiting_on:
 * 'stripe' | 'buildbase'`), or null.
 */
export function outsideOf(outcome: Record<string, unknown>): Outside | null {
  return isOutside(outcome.waiting_on) ? outcome.waiting_on : null;
}

/** Each group in the creator's words, for the AI agents screen. */
export const GROUP_TEXT: Record<AgentGroup, { name: string; covers: string }> =
  {
    live: {
      name: 'Your live page',
      covers:
        'Publish, go back to an earlier version, take a page offline or hide it from search, and change short links and published policies.',
    },
    manage: {
      name: 'Your pages',
      covers:
        'Make a new page, change a page’s address, turn its preview link on or off, and ask us to look again at a paused page.',
    },
    delete: {
      name: 'Deleting',
      covers:
        'Delete a page, which you can bring back for 30 days, and bring a deleted page back.',
    },
    team: {
      name: 'Your team',
      covers:
        'Invite people to a page, change what they can do there, and remove them.',
    },
    billing: {
      name: 'Buying',
      covers:
        'Buy a page so it can go live, or a section pack for it. You always confirm here and pay on the checkout page.',
    },
    selling: {
      name: 'Selling',
      covers:
        'Seller terms, payments, what’s on sale and publishing a page that sells. Someone who may decide always confirms here.',
    },
  };

/** A request's status in the creator's words. */
export const STATUS_TEXT: Record<RequestStatus, string> = {
  pending: 'Waiting for you',
  running: 'Running',
  done: 'Done',
  failed: 'Didn’t work',
  declined: 'You said no',
  expired: 'Expired',
  cancelled: 'Cancelled',
};
