// The built-in AI's rows (migration 0118): the shares and the spending limit
// the Levuche team sets, one row of numbers a request, and the page as it
// was before the last request, for Undo. What a person asked is never kept.
import type { D1Database } from '@cloudflare/workers-types';
import type { Trouble } from './chat.ts';
import { BUILT_IN_AI } from './page-tools.ts';
import {
  isProviderId,
  PROVIDER_IDS,
  type ProviderId,
  type Used,
} from './providers.ts';
import type { Share } from './split.ts';

/** Requests one person may make a day. */
export const ASKS_A_DAY = 30;
/** A request still "running" after this long was cut off. */
export const RUNNING_MS = 4 * 60_000;
/** Days a request's numbers are kept. */
export const KEEP_REQUEST_DAYS = 400;
/** Days a page's Undo is kept. */
export const KEEP_UNDO_DAYS = 7;

/** How long an AI that couldn't answer is left alone. */
const REST_MS: Readonly<Record<Trouble, number>> = {
  credit: 10 * 60_000,
  busy: 60_000,
  gone: 24 * 3600_000,
  refused: 0,
  error: 2 * 60_000,
};

export interface AiProviderRow {
  id: ProviderId;
  weight: number;
  restingUntil: string | null;
  restingFor: Trouble | null;
}

export interface AiSettings {
  openTo: 'team' | 'everyone';
  monthCapCents: number;
  splitSince: string;
  changedBy: string | null;
  changedAt: string | null;
  providers: AiProviderRow[];
}

/** One AI's numbers over some days, for the team's screen. */
export interface AiResults {
  id: ProviderId;
  /** Requests it answered. */
  requests: number;
  /** Requests that were its turn, whoever answered. */
  turns: number;
  done: number;
  failed: number;
  changes: number;
  turnedDown: number;
  liked: number;
  disliked: number;
  undone: number;
  costMicros: number;
  tokensIn: number;
  tokensOut: number;
  /** Milliseconds a request that worked took, on average. */
  ms: number;
}

export type RequestState = 'done' | 'partly' | 'failed' | 'stopped';

export interface Finished {
  state: RequestState;
  provider: ProviderId;
  problem?: string;
  sectionsAdded: number;
  changes: number;
  turnedDown: number;
  rounds: number;
  used: Used;
  costMicros: number;
  ms: number;
}

/** Why a request can't start. */
export type NotNow = 'off' | 'month' | 'day' | 'person' | 'running';

const iso = (ms: number) => new Date(ms).toISOString();
/** A month's start, and a day's, in UTC. */
const monthOf = (now: Date) => `${now.toISOString().slice(0, 7)}-01`;
const dayOf = (now: Date) => now.toISOString().slice(0, 10);

/**
 * The most a day may cost, in cents: a tenth of the month's, so one bad day
 * can't spend it all.
 */
export const dayCapCents = (monthCapCents: number) =>
  Math.ceil(monthCapCents / 10);

interface PageCopy {
  blocks: Record<string, unknown>[];
  layouts: Record<string, unknown>[];
  theme: string;
}

export function aiStore(db: D1Database) {
  return {
    async settings(): Promise<AiSettings> {
      const [one, rows] = await db.batch<Record<string, unknown>>([
        db.prepare('SELECT * FROM ai_settings WHERE id = 1'),
        db.prepare('SELECT * FROM ai_providers'),
      ]);
      const row = one.results[0] ?? {};
      return {
        openTo: row.open_to === 'everyone' ? 'everyone' : 'team',
        monthCapCents: Number(row.month_cap_cents ?? 0),
        splitSince: String(row.split_since ?? ''),
        changedBy: (row.changed_by as string | null) ?? null,
        changedAt: (row.changed_at as string | null) ?? null,
        providers: PROVIDER_IDS.flatMap((id) => {
          const found = rows.results.find((one) => one.id === id);
          return found
            ? [
                {
                  id,
                  weight: Number(found.weight),
                  restingUntil: (found.resting_until as string | null) ?? null,
                  restingFor: (found.resting_for as Trouble | null) ?? null,
                },
              ]
            : [];
        }),
      };
    },

    /** Saves what the team set. New shares are counted from now. */
    async save(
      next: {
        weights: Readonly<Record<ProviderId, number>>;
        openTo: 'team' | 'everyone';
        monthCapCents: number;
      },
      by: string,
      now = new Date()
    ) {
      const before = await this.settings();
      const moved = before.providers.some(
        (one) => one.weight !== next.weights[one.id]
      );
      await db.batch([
        ...PROVIDER_IDS.map((id) =>
          db
            .prepare(
              // Setting the shares again also asks an AI that was resting.
              `UPDATE ai_providers SET weight = ?2, resting_until = NULL,
               resting_for = NULL WHERE id = ?1`
            )
            .bind(id, next.weights[id])
        ),
        db
          .prepare(
            `UPDATE ai_settings SET open_to = ?1, month_cap_cents = ?2,
             split_since = ?3, changed_by = ?4, changed_at = ?5 WHERE id = 1`
          )
          .bind(
            next.openTo,
            next.monthCapCents,
            moved ? now.toISOString() : before.splitSince,
            by,
            now.toISOString()
          ),
      ]);
    },

    /** Each AI's share, with how many requests were its turn so far. */
    async shares(settings: AiSettings): Promise<Share[]> {
      const { results } = await db
        .prepare(
          `SELECT turn_of AS id, count(*) AS turns FROM ai_requests
           WHERE made_at >= ?1 GROUP BY turn_of`
        )
        .bind(settings.splitSince)
        .all<{ id: string; turns: number }>();
      return settings.providers.map(({ id, weight }) => ({
        id,
        weight,
        turns: results.find((row) => row.id === id)?.turns ?? 0,
      }));
    },

    /** Leaves an AI alone for a while, and keeps why for the team's screen. */
    async rest(id: ProviderId, why: Trouble, now = new Date()) {
      const ms = REST_MS[why];
      if (!ms) return;
      await db
        .prepare(
          `UPDATE ai_providers SET resting_until = ?2, resting_for = ?3
           WHERE id = ?1`
        )
        .bind(id, iso(now.getTime() + ms), why)
        .run();
    },

    /** It answered: whatever was wrong with it is over. */
    async awake(id: ProviderId) {
      await db
        .prepare(
          `UPDATE ai_providers SET resting_until = NULL, resting_for = NULL
           WHERE id = ?1 AND resting_for IS NOT NULL`
        )
        .bind(id)
        .run();
    },

    /** What was spent this month and today, in millionths of a dollar. */
    async spent(now = new Date()) {
      const row = await db
        .prepare(
          `SELECT coalesce(sum(cost_micros), 0) AS month,
           coalesce(sum(CASE WHEN made_at >= ?2 THEN cost_micros END), 0)
             AS day
           FROM ai_requests WHERE made_at >= ?1`
        )
        .bind(monthOf(now), dayOf(now))
        .first<{ month: number; day: number }>();
      return { month: row?.month ?? 0, day: row?.day ?? 0 };
    },

    /** Requests this person may still make today. */
    async left(userId: string, now = new Date()): Promise<number> {
      const row = await db
        .prepare(
          `SELECT count(*) AS n FROM ai_requests
           WHERE user_id = ?1 AND made_at >= ?2`
        )
        .bind(userId, dayOf(now))
        .first<{ n: number }>();
      return Math.max(0, ASKS_A_DAY - (row?.n ?? 0));
    },

    /** Why a request can't start now, or null when it can. */
    async notNow(
      settings: AiSettings,
      { siteId, userId }: { siteId: string; userId: string },
      now = new Date()
    ): Promise<NotNow | null> {
      if (!settings.providers.some((one) => one.weight > 0)) return 'off';
      const [spent, left, running] = await Promise.all([
        this.spent(now),
        this.left(userId, now),
        db
          .prepare(
            `SELECT 1 AS yes FROM ai_requests
             WHERE site_id = ?1 AND state = 'running' AND stop_at IS NULL
             AND made_at > ?2`
          )
          .bind(siteId, iso(now.getTime() - RUNNING_MS))
          .first(),
      ]);
      // A cent is 10,000 millionths of a dollar.
      if (spent.month >= settings.monthCapCents * 10_000) return 'month';
      if (spent.day >= dayCapCents(settings.monthCapCents) * 10_000)
        return 'day';
      if (left === 0) return 'person';
      return running ? 'running' : null;
    },

    /** Writes a request down before the AI is asked, so its turn counts. */
    async start(
      request: {
        siteId: string;
        pageId: string;
        userId: string;
        turnOf: ProviderId;
        provider: ProviderId;
      },
      now = new Date()
    ): Promise<string> {
      const id = crypto.randomUUID();
      await db
        .prepare(
          `INSERT INTO ai_requests
           (id, site_id, page_id, user_id, turn_of, provider, made_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
        )
        .bind(
          id,
          request.siteId,
          request.pageId,
          request.userId,
          request.turnOf,
          request.provider,
          now.toISOString()
        )
        .run();
      return id;
    },

    /** Stop was pressed: only by the person whose request it is. */
    async stop(id: string, siteId: string, userId: string, now = new Date()) {
      await db
        .prepare(
          `UPDATE ai_requests SET stop_at = ?4
           WHERE id = ?1 AND site_id = ?2 AND user_id = ?3
           AND state = 'running' AND stop_at IS NULL`
        )
        .bind(id, siteId, userId, now.toISOString())
        .run();
    },

    async stopped(id: string): Promise<boolean> {
      const row = await db
        .prepare(
          'SELECT 1 AS yes FROM ai_requests WHERE id = ?1 AND stop_at IS NOT NULL'
        )
        .bind(id)
        .first();
      return row !== null;
    },

    async finish(id: string, end: Finished) {
      await db
        .prepare(
          `UPDATE ai_requests SET state = ?2, provider = ?3, problem = ?4,
           sections_added = ?5, changes = ?6, turned_down = ?7, rounds = ?8,
           tokens_in = ?9, tokens_cached = ?10, tokens_kept = ?11,
           tokens_out = ?12, cost_micros = ?13, ms = ?14 WHERE id = ?1`
        )
        .bind(
          id,
          end.state,
          end.provider,
          end.problem?.slice(0, 40) ?? null,
          end.sectionsAdded,
          end.changes,
          end.turnedDown,
          end.rounds,
          end.used.in,
          end.used.cached,
          end.used.kept,
          end.used.out,
          end.costMicros,
          end.ms
        )
        .run();
    },

    /** What the person thought of it: only of their own request. */
    async rate(id: string, siteId: string, userId: string, rating: 1 | -1) {
      const { meta } = await db
        .prepare(
          `UPDATE ai_requests SET rating = ?4
           WHERE id = ?1 AND site_id = ?2 AND user_id = ?3`
        )
        .bind(id, siteId, userId, rating)
        .run();
      return meta.changes > 0;
    },

    /** Keeps the page as it is now, for Undo. */
    async keepPage(
      { siteId, pageId }: { siteId: string; pageId: string },
      requestId: string,
      now = new Date()
    ) {
      const [blocks, layouts, sites] = await db.batch<Record<string, unknown>>([
        db
          .prepare(
            `SELECT id, type, props, position, created_at FROM blocks
             WHERE page_id = ?1 ORDER BY position, created_at`
          )
          .bind(pageId),
        db
          .prepare('SELECT screen, items FROM layouts WHERE page_id = ?1')
          .bind(pageId),
        db.prepare('SELECT theme FROM sites WHERE id = ?1').bind(siteId),
      ]);
      const copy: PageCopy = {
        blocks: blocks.results,
        layouts: layouts.results,
        theme: String(sites.results[0]?.theme ?? '{}'),
      };
      await db
        .prepare(
          `INSERT INTO ai_undo (page_id, site_id, request_id, page, made_at)
           VALUES (?1, ?2, ?3, ?4, ?5)
           ON CONFLICT (page_id) DO UPDATE SET
           request_id = excluded.request_id, page = excluded.page,
           draft_after = NULL, made_at = excluded.made_at`
        )
        .bind(
          pageId,
          siteId,
          requestId,
          JSON.stringify(copy),
          now.toISOString()
        )
        .run();
    },

    /** Notes the draft's time once the AI is done, which Undo compares. */
    async doneAt(pageId: string, requestId: string) {
      await db
        .prepare(
          `UPDATE ai_undo SET draft_after =
             (SELECT draft_changed_at FROM sites WHERE id = ai_undo.site_id)
           WHERE page_id = ?1 AND request_id = ?2`
        )
        .bind(pageId, requestId)
        .run();
    },

    /**
     * Puts the page back as it was before its last request: its sections
     * with their own ids, their places and the look. 'changed' when the
     * draft was changed since, as Undo would lose that; 'working' while the
     * AI, just stopped, finishes what it was doing; 'gone' when there is
     * nothing to put back.
     */
    async undo(
      { siteId, pageId }: { siteId: string; pageId: string },
      requestId: string,
      now = new Date()
    ): Promise<'done' | 'changed' | 'working' | 'gone'> {
      const row = await db
        .prepare(
          `SELECT u.page, u.made_at AS madeAt,
             u.draft_after AS after, u.draft_after IS s.draft_changed_at AS same,
             r.state = 'running' AS running
           FROM ai_undo u JOIN sites s ON s.id = u.site_id
           JOIN ai_requests r ON r.id = u.request_id
           WHERE u.page_id = ?1 AND u.site_id = ?2 AND u.request_id = ?3`
        )
        .bind(pageId, siteId, requestId)
        .first<{
          page: string;
          madeAt: string;
          after: string | null;
          same: number;
          running: number;
        }>();
      if (!row) return 'gone';
      if (!row.after) return row.running ? 'working' : 'gone';
      if (!row.same) return 'changed';
      const copy = JSON.parse(row.page) as PageCopy;
      await db.batch([
        // Only what the AI added goes: a section that stays keeps what hangs
        // on its row, such as the style it follows.
        db
          .prepare(
            `DELETE FROM blocks WHERE page_id = ?1
             AND id NOT IN (SELECT value FROM json_each(?2))`
          )
          .bind(pageId, JSON.stringify(copy.blocks.map((block) => block.id))),
        db.prepare('DELETE FROM layouts WHERE page_id = ?1').bind(pageId),
        ...copy.blocks.map((block) =>
          db
            .prepare(
              `INSERT INTO blocks (id, page_id, type, props, position, created_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6)
               ON CONFLICT (id) DO UPDATE SET type = excluded.type,
               props = excluded.props, position = excluded.position
               WHERE page_id = excluded.page_id`
            )
            .bind(
              block.id,
              pageId,
              block.type,
              block.props,
              block.position,
              block.created_at
            )
        ),
        ...copy.layouts.map((layout) =>
          db
            .prepare(
              'INSERT INTO layouts (page_id, screen, items) VALUES (?1, ?2, ?3)'
            )
            .bind(pageId, layout.screen, layout.items)
        ),
        db
          .prepare(
            `UPDATE sites SET theme = ?2,
             draft_changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ?1`
          )
          .bind(siteId, copy.theme),
        // Publish no longer lists what isn't there any more.
        db
          .prepare(
            `UPDATE agent_changes SET discarded_at = ?4
             WHERE site_id = ?1 AND client_id = ?2 AND changed_at >= ?3
             AND discarded_at IS NULL`
          )
          .bind(siteId, BUILT_IN_AI, row.madeAt, now.toISOString()),
        db
          .prepare('UPDATE ai_requests SET undone_at = ?2 WHERE id = ?1')
          .bind(requestId, now.toISOString()),
        db.prepare('DELETE FROM ai_undo WHERE page_id = ?1').bind(pageId),
      ]);
      return 'done';
    },

    /** Each AI's numbers since `since`, for the team's screen. */
    async results(since: string): Promise<AiResults[]> {
      const [answered, turns] = await db.batch<Record<string, unknown>>([
        db
          .prepare(
            `SELECT provider AS id, count(*) AS requests,
             sum(state = 'done') AS done, sum(state = 'failed') AS failed,
             sum(changes) AS changes, sum(turned_down) AS turnedDown,
             sum(rating = 1) AS liked, sum(rating = -1) AS disliked,
             sum(undone_at IS NOT NULL) AS undone,
             sum(cost_micros) AS costMicros,
             sum(tokens_in + tokens_cached + tokens_kept) AS tokensIn,
             sum(tokens_out) AS tokensOut,
             avg(CASE WHEN state = 'done' THEN ms END) AS ms
             FROM ai_requests WHERE made_at >= ?1 AND state != 'running'
             GROUP BY provider`
          )
          .bind(since),
        db
          .prepare(
            `SELECT turn_of AS id, count(*) AS turns FROM ai_requests
             WHERE made_at >= ?1 GROUP BY turn_of`
          )
          .bind(since),
      ]);
      const read = (rows: Record<string, unknown>[], id: string) =>
        rows.find((row) => row.id === id) ?? {};
      return PROVIDER_IDS.map((id) => {
        const row = read(answered.results, id);
        const n = (name: string) => Math.round(Number(row[name] ?? 0));
        return {
          id,
          requests: n('requests'),
          turns: Number(read(turns.results, id).turns ?? 0),
          done: n('done'),
          failed: n('failed'),
          changes: n('changes'),
          turnedDown: n('turnedDown'),
          liked: n('liked'),
          disliked: n('disliked'),
          undone: n('undone'),
          costMicros: n('costMicros'),
          tokensIn: n('tokensIn'),
          tokensOut: n('tokensOut'),
          ms: n('ms'),
        };
      });
    },

    /** Removes what is older than we keep. */
    async purge(now = new Date()) {
      const before = (days: number) => iso(now.getTime() - days * 86_400_000);
      await db.batch([
        db
          .prepare('DELETE FROM ai_undo WHERE made_at < ?1')
          .bind(before(KEEP_UNDO_DAYS)),
        db
          .prepare('DELETE FROM ai_requests WHERE made_at < ?1')
          .bind(before(KEEP_REQUEST_DAYS)),
      ]);
    },
  };
}

/** The weights a form sent, or null when one isn't a whole 0 to 100. */
export function readWeights(
  get: (name: string) => unknown
): Record<ProviderId, number> | null {
  const weights = {} as Record<ProviderId, number>;
  for (const id of PROVIDER_IDS) {
    const text = String(get(`weight-${id}`) ?? '').trim();
    if (!/^\d{1,3}$/.test(text) || Number(text) > 100) return null;
    weights[id] = Number(text);
  }
  return Object.keys(weights).every(isProviderId) ? weights : null;
}
