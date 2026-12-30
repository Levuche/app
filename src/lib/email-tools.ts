/*
 * A page's newsletter sign-ups, sent on to the email tools its owner
 * connected (docs/SITES.md, "Email tools"): Mailchimp, Kit, MailerLite,
 * Klaviyo and beehiiv, each with one key and one list. Our server does it
 * after the sign-up was kept; the page runs no script.
 *
 * Only newsletter sign-ups are sent, once confirmed where they're asked to
 * (the same moment as `subscriber.added` in event-sends.ts). A contact form
 * or a Form section never adds anyone, and neither does buying.
 *
 * A send is written down first (email_tool_sends), tried at once, then again
 * by the sites Worker's five-minute timer, with the waits of event-sends.ts.
 * It holds the sign-up's id: the email is read from form_answers when it's
 * sent, so a sign-up deleted meanwhile is never sent on, and no email is
 * copied or logged. When a tool refuses the key, or the list is gone, the
 * connection stops and its sign-ups wait until it works again.
 *
 * Plain functions with the database and `fetch` passed in, so both Workers
 * and node's tests use them.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { FormAnswer } from '@levuche/ui';
import {
  addPerson,
  type Added,
  checkKey,
  type KeyCheck,
  type Outcome,
  type ToolList,
} from './email-tool-calls.ts';
import { openKey, sealKey } from './email-tool-keys.ts';
import { EMAIL_TOOLS, type EmailToolId } from './email-tool-words.ts';
import { KEEP_SENDS_DAYS, RETRY_AFTER, type SendRun } from './event-sends.ts';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** While one Worker sends it, no other picks it up. */
const LEASE = 10 * MINUTE;
/** The most sends one run takes: up to four calls each. */
const RUN_MAX = 40;

export type SendState = 'waiting' | 'sent' | 'left' | 'failed' | 'gone';

/**
 * Why a connection stopped: the tool doesn't know the key, the key may not
 * add people there, or the list is gone.
 */
export type StoppedFor = 'key' | 'access' | 'list';

/** A connection as the screen shows it: never its key, but the end of it. */
export interface EmailConnection {
  id: string;
  tool: EmailToolId;
  keyEnd: string;
  keyAt: string;
  account: string | null;
  listId: string | null;
  listName: string | null;
  askToConfirm: boolean;
  stoppedFor: StoppedFor | null;
  /** Sign-ups on their way, or held until it works again. */
  waiting: number;
  /** What came of its newest send that ended or failed, if any. */
  last: { state: SendState; outcome: Outcome | null; at: string } | null;
}

export interface EmailSend {
  id: string;
  tool: EmailToolId;
  madeAt: string;
  state: SendState;
  outcome: Outcome | null;
}

export interface ToolSettings {
  /** What keys are sealed with (sealSecret), or null where it isn't set. */
  secret: string | null;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

const clock = ({ now }: ToolSettings) => (now ?? (() => new Date()))();

type ConnectionRow = Omit<EmailConnection, 'askToConfirm' | 'last'> & {
  askToConfirm: 0 | 1;
  last: string | null;
};

/** What saving a key says: the lists to pick from, or why not. */
export type SavedKey =
  | {
      ok: true;
      id: string;
      account: string | null;
      lists: ToolList[];
      /** The list it had is in this account too, so nothing is left to pick. */
      kept: boolean;
    }
  | Extract<KeyCheck, { ok: false }>
  | { ok: false; why: 'no-secret' };

/** What asking the tool with the kept key says. */
export type Asked =
  | Extract<KeyCheck, { ok: true }>
  | Extract<KeyCheck, { ok: false }>
  | { ok: false; why: 'gone' };

/** A page's email tools. Only with a site getSite() answered. */
export function emailTools(
  db: D1Database,
  siteId: string,
  settings: ToolSettings
) {
  /** Asks the tool with the kept key. */
  async function ask(id: string): Promise<Asked> {
    const row = await db
      .prepare(
        `SELECT tool, key_sealed AS sealed FROM email_tools
         WHERE id = ?1 AND site_id = ?2`
      )
      .bind(id, siteId)
      .first<{ tool: EmailToolId; sealed: string }>();
    if (!row) return { ok: false, why: 'gone' };
    const key =
      settings.secret &&
      (await openKey(settings.secret, { id, siteId }, row.sealed));
    const answer: KeyCheck = key
      ? await checkKey(row.tool, key, settings.fetchFn)
      : { ok: false, why: 'key' };
    if (!answer.ok && (answer.why === 'key' || answer.why === 'access'))
      await stop(db, id, answer.why, clock(settings)).run();
    return answer;
  }

  return {
    async list(): Promise<EmailConnection[]> {
      const { results } = await db
        .prepare(
          `SELECT t.id, t.tool, t.key_end AS keyEnd, t.key_at AS keyAt,
             t.account, t.list_id AS listId, t.list_name AS listName,
             t.ask_to_confirm AS askToConfirm, t.stopped_for AS stoppedFor,
             (SELECT COUNT(*) FROM email_tool_sends s
              WHERE s.connection_id = t.id AND s.state = 'waiting') AS waiting,
             (SELECT json_object('state', s.state, 'outcome', s.outcome,
                'at', COALESCE(s.done_at, s.made_at))
              FROM email_tool_sends s
              WHERE s.connection_id = t.id AND s.outcome IS NOT NULL
                AND s.state != 'gone'
              ORDER BY COALESCE(s.done_at, s.made_at) DESC, s.id LIMIT 1
             ) AS last
           FROM email_tools t WHERE t.site_id = ?1`
        )
        .bind(siteId)
        .all<ConnectionRow>();
      return results.map((row) => ({
        ...row,
        askToConfirm: row.askToConfirm === 1,
        last: row.last
          ? (JSON.parse(row.last) as NonNullable<EmailConnection['last']>)
          : null,
      }));
    },

    /**
     * Checks a key with its tool, and keeps it sealed: a new connection, or a
     * new key for the one there is. A key the tool refuses changes nothing.
     */
    async saveKey(
      tool: EmailToolId,
      typed: string,
      by: string
    ): Promise<SavedKey> {
      const { secret } = settings;
      if (!secret) return { ok: false, why: 'no-secret' };
      const key = typed.trim();
      const checked = await checkKey(tool, key, settings.fetchFn);
      if (!checked.ok) return checked;
      const { account, lists } = checked;
      const at = clock(settings).toISOString();
      // Made in one statement where there's none; a second tab that was
      // faster is found by the second turn.
      for (let turn = 0; turn < 2; turn += 1) {
        const there = await db
          .prepare(
            `SELECT id, list_id AS listId FROM email_tools
             WHERE site_id = ?1 AND tool = ?2`
          )
          .bind(siteId, tool)
          .first<{ id: string; listId: string | null }>();
        const id = there?.id ?? crypto.randomUUID();
        const sealed = await sealKey(secret, { id, siteId }, key);
        if (!there) {
          const { meta } = await db
            .prepare(
              `INSERT INTO email_tools
                 (id, site_id, tool, key_sealed, key_end, key_at, account,
                  made_by, made_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?6)
               ON CONFLICT (site_id, tool) DO NOTHING`
            )
            .bind(id, siteId, tool, sealed, key.slice(-4), at, account, by)
            .run();
          if (meta.changes > 0)
            return { ok: true, id, account, lists, kept: false };
          continue;
        }
        const kept = lists.find((one) => one.id === there.listId);
        const [{ meta }] = await db.batch([
          db
            .prepare(
              `UPDATE email_tools SET key_sealed = ?3, key_end = ?4,
                 key_at = ?5, account = ?6, list_id = ?7, list_name = ?8,
                 stopped_at = NULL, stopped_for = NULL, told_at = NULL
               WHERE id = ?1 AND site_id = ?2`
            )
            .bind(
              id,
              siteId,
              sealed,
              key.slice(-4),
              at,
              account,
              kept?.id ?? null,
              kept?.name ?? null
            ),
          sendWaitingNow(db, id, at),
        ]);
        if (meta.changes > 0)
          return { ok: true, id, account, lists, kept: kept !== undefined };
      }
      return { ok: false, why: 'down' };
    },

    /** The lists to pick from, asked of the tool now. */
    lists: ask,

    /**
     * Asks the tool whether the connection works: reads only. One that had
     * stopped goes on when it does, but for a key that may not add people:
     * reading can't show that it may now, so that takes a new key.
     */
    async check(id: string): Promise<Asked | { ok: false; why: 'list' }> {
      const answer = await ask(id);
      if (!answer.ok) return answer;
      const now = clock(settings);
      const row = await db
        .prepare(
          `SELECT list_id AS listId, stopped_for AS stoppedFor
           FROM email_tools WHERE id = ?1 AND site_id = ?2`
        )
        .bind(id, siteId)
        .first<{ listId: string | null; stoppedFor: StoppedFor | null }>();
      if (!row) return { ok: false, why: 'gone' };
      if (row.stoppedFor === 'access') return { ok: false, why: 'access' };
      if (row.listId && !answer.lists.some((one) => one.id === row.listId)) {
        await stop(db, id, 'list', now).run();
        return { ok: false, why: 'list' };
      }
      await db.batch([
        db
          .prepare(
            `UPDATE email_tools SET stopped_at = NULL, stopped_for = NULL,
               told_at = NULL
             WHERE id = ?1 AND site_id = ?2 AND stopped_at IS NOT NULL`
          )
          .bind(id, siteId),
        ...(row.listId ? [sendWaitingNow(db, id, now.toISOString())] : []),
      ]);
      return answer;
    },

    /**
     * Picks the list new sign-ups join, from the tool's own lists only, and
     * whether the tool asks them to confirm. From the first pick on,
     * sign-ups are sent.
     */
    async pickList(
      id: string,
      listId: string,
      askToConfirm: boolean
    ): Promise<
      { ok: true; list: ToolList } | Exclude<Asked, { ok: true }> | NoList
    > {
      const answer = await ask(id);
      if (!answer.ok) return answer;
      const list = answer.lists.find((one) => one.id === listId);
      if (!list) return { ok: false, why: 'no-list', lists: answer.lists };
      const at = clock(settings).toISOString();
      const [{ meta }] = await db.batch([
        db
          .prepare(
            `UPDATE email_tools SET list_id = ?3, list_name = ?4,
               ask_to_confirm = ?5, connected_at = COALESCE(connected_at, ?6),
               stopped_at = CASE WHEN stopped_for = 'access'
                 THEN stopped_at END,
               told_at = CASE WHEN stopped_for = 'access' THEN told_at END,
               stopped_for = CASE WHEN stopped_for = 'access'
                 THEN stopped_for END
             WHERE id = ?1 AND site_id = ?2`
          )
          .bind(id, siteId, list.id, list.name, askToConfirm ? 1 : 0, at),
        sendWaitingNow(db, id, at),
      ]);
      return meta.changes > 0 ? { ok: true, list } : { ok: false, why: 'gone' };
    },

    /** Deletes the key, and what was still to be sent, at once. */
    async disconnect(id: string) {
      const [, { meta }] = await db.batch([
        db
          .prepare(
            `DELETE FROM email_tool_sends
             WHERE connection_id = ?1 AND site_id = ?2`
          )
          .bind(id, siteId),
        db
          .prepare('DELETE FROM email_tools WHERE id = ?1 AND site_id = ?2')
          .bind(id, siteId),
      ]);
      return meta.changes > 0;
    },

    /** The last sends, newest first: when and how, never who. */
    async sends(limit = 20): Promise<EmailSend[]> {
      const { results } = await db
        .prepare(
          `SELECT s.id, t.tool, s.made_at AS madeAt, s.state, s.outcome
           FROM email_tool_sends s JOIN email_tools t ON t.id = s.connection_id
           WHERE s.site_id = ?1 ORDER BY s.made_at DESC, s.id LIMIT ?2`
        )
        .bind(siteId, limit)
        .all<EmailSend>();
      return results;
    },

    /** Puts one that was given up on back in line, with all its tries. */
    async again(id: string) {
      const { meta } = await db
        .prepare(
          `UPDATE email_tool_sends SET state = 'waiting', tries = 0,
             next_at = ?3, done_at = NULL
           WHERE id = ?1 AND site_id = ?2 AND state = 'failed'`
        )
        .bind(id, siteId, clock(settings).toISOString())
        .run();
      return meta.changes > 0;
    },
  };
}

/** The list asked for isn't one of the account's; the ones it has. */
export interface NoList {
  ok: false;
  why: 'no-list';
  lists: ToolList[];
}

const stop = (db: D1Database, id: string, why: StoppedFor, now: Date) =>
  db
    .prepare(
      `UPDATE email_tools SET stopped_at = ?3, stopped_for = ?2
       WHERE id = ?1 AND stopped_at IS NULL`
    )
    .bind(id, why, now.toISOString());

/** What waited is due now, for the timer's next run. */
const sendWaitingNow = (db: D1Database, id: string, at: string) =>
  db
    .prepare(
      `UPDATE email_tool_sends SET next_at = ?2
       WHERE connection_id = ?1 AND state = 'waiting' AND next_at > ?2`
    )
    .bind(id, at);

/**
 * Writes a sign-up down for each email tool the page has connected, one
 * that's stopped too: it goes once that works again. Gives the sends' ids;
 * none for a sign-up that already came.
 */
export async function queueSignup(
  db: D1Database,
  siteId: string,
  answerId: string,
  now = new Date()
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT id FROM email_tools
       WHERE site_id = ?1 AND connected_at IS NOT NULL`
    )
    .bind(siteId)
    .all<{ id: string }>();
  if (!results.length) return [];
  const sends = results.map((one) => ({ id: crypto.randomUUID(), to: one.id }));
  const written = await db.batch(
    sends.map((send) =>
      db
        .prepare(
          `INSERT INTO email_tool_sends
             (id, connection_id, site_id, answer_id, made_at, next_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?5)
           ON CONFLICT (connection_id, answer_id) DO NOTHING`
        )
        .bind(send.id, send.to, siteId, answerId, now.toISOString())
    )
  );
  return sends
    .filter((_, at) => written[at].meta.changes > 0)
    .map(({ id }) => id);
}

interface Due {
  id: string;
  connectionId: string;
  siteId: string;
  answerId: string;
  tries: number;
}

/**
 * Sends what's due: the sends named, or up to `limit` of everyone's. Each is
 * taken with one statement that also moves its next try ahead, so the timer
 * and the request that made it never send it twice. One connection's go one
 * after another, as the tools allow only so many calls at once.
 */
export async function sendSignups(
  db: D1Database,
  settings: ToolSettings,
  { ids, limit = RUN_MAX }: { ids?: readonly string[]; limit?: number } = {}
): Promise<SendRun> {
  const run: SendRun = { sent: 0, failed: 0 };
  if ((ids && !ids.length) || !settings.secret) return run;
  const now = clock(settings);
  const { results } = await db
    .prepare(
      `UPDATE email_tool_sends SET tries = tries + 1, next_at = ?2
       WHERE id IN (
         SELECT s.id FROM email_tool_sends s
         JOIN email_tools t ON t.id = s.connection_id
         WHERE s.state = 'waiting' AND s.next_at <= ?1
         AND t.stopped_at IS NULL AND t.list_id IS NOT NULL
         AND (?3 IS NULL OR s.id IN (SELECT value FROM json_each(?3)))
         ORDER BY s.next_at LIMIT ?4
       ) AND state = 'waiting'
       RETURNING id, connection_id AS connectionId, site_id AS siteId,
         answer_id AS answerId, tries`
    )
    .bind(
      now.toISOString(),
      new Date(now.getTime() + LEASE).toISOString(),
      ids ? JSON.stringify(ids) : null,
      limit
    )
    .all<Due>();
  const byConnection = new Map<string, Due[]>();
  for (const due of results)
    byConnection.set(due.connectionId, [
      ...(byConnection.get(due.connectionId) ?? []),
      due,
    ]);
  await Promise.all(
    [...byConnection.values()].map(async (group) => {
      try {
        await sendGroup(db, settings, settings.secret!, group, now, run);
      } catch (error) {
        // They wait for the end of their lease, and are tried again.
        run.failed += 1;
        console.error(
          'email-tool-send-failed',
          error instanceof Error ? error.name : 'unknown'
        );
      }
    })
  );
  return run;
}

/** One connection's sends, until they're done or the tool says stop. */
async function sendGroup(
  db: D1Database,
  { fetchFn }: ToolSettings,
  secret: string,
  group: readonly Due[],
  now: Date,
  run: SendRun
) {
  const [{ connectionId: id, siteId }] = group;
  /** Back as they were, for sends the tool was never asked about. */
  const putBack = (from: number, next = now) =>
    db
      .prepare(
        `UPDATE email_tool_sends SET tries = tries - 1, next_at = ?2
         WHERE state = 'waiting'
         AND id IN (SELECT value FROM json_each(?1))`
      )
      .bind(
        JSON.stringify(group.slice(from).map((one) => one.id)),
        next.toISOString()
      );
  const to = await db
    .prepare(
      `SELECT t.tool, t.key_sealed AS sealed, t.list_id AS listId,
         t.ask_to_confirm AS askToConfirm
       FROM email_tools t JOIN sites s ON s.id = t.site_id
       WHERE t.id = ?1 AND t.stopped_at IS NULL AND t.list_id IS NOT NULL
       AND s.status != 'deleted'`
    )
    .bind(id)
    .first<{
      tool: EmailToolId;
      sealed: string;
      listId: string;
      askToConfirm: 0 | 1;
    }>();
  if (!to) {
    await putBack(0).run();
    return;
  }
  const key = await openKey(secret, { id, siteId }, to.sealed);
  if (key === null) {
    run.failed += 1;
    await db.batch([stop(db, id, 'key', now), putBack(0)]);
    return;
  }
  for (const [at, due] of group.entries()) {
    const person = await personOf(db, due);
    const added: Added | null = person
      ? await addPerson(
          to.tool,
          key,
          { listId: to.listId, askToConfirm: to.askToConfirm === 1 },
          person,
          fetchFn
        )
      : null;
    if (!added) {
      await finish(db, due.id, 'gone', null, now).run();
      continue;
    }
    const { outcome } = added;
    if (outcome === 'added' || outcome === 'left') {
      run.sent += 1;
      await finish(
        db,
        due.id,
        outcome === 'added' ? 'sent' : 'left',
        outcome,
        now
      ).run();
      continue;
    }
    run.failed += 1;
    if (outcome === 'refused') {
      await finish(db, due.id, 'failed', outcome, now).run();
      continue;
    }
    if (outcome === 'key' || outcome === 'access' || outcome === 'list') {
      // Not this sign-up's fault: they all wait until it works again.
      await db.batch([stop(db, id, outcome, now), putBack(at)]);
      return;
    }
    // Too many at once, or no answer: this one waits its turn, and the rest
    // of this run isn't sent into the same trouble.
    const asked = outcome === 'wait' ? (added.seconds ?? 0) * 1000 : 0;
    const wait = RETRY_AFTER[due.tries - 1];
    await db.batch([
      wait === undefined
        ? finish(db, due.id, 'failed', outcome, now)
        : finish(
            db,
            due.id,
            'waiting',
            outcome,
            now,
            new Date(now.getTime() + Math.max(wait * MINUTE, asked))
          ),
      putBack(
        at + 1,
        new Date(now.getTime() + Math.max(RETRY_AFTER[0] * MINUTE, asked))
      ),
    ]);
    return;
  }
}

const finish = (
  db: D1Database,
  id: string,
  state: SendState,
  outcome: Outcome | null,
  now: Date,
  next?: Date
) =>
  db
    .prepare(
      `UPDATE email_tool_sends SET state = ?2, outcome = ?3,
         next_at = COALESCE(?4, next_at),
         done_at = CASE WHEN ?2 = 'waiting' THEN NULL ELSE ?5 END
       WHERE id = ?1 AND state = 'waiting'`
    )
    .bind(id, state, outcome, next?.toISOString() ?? null, now.toISOString());

/** The email of a sign-up, read now, or null when it's gone. */
async function personOf(db: D1Database, { answerId, siteId }: Due) {
  const row = await db
    .prepare(
      `SELECT a.answers, (SELECT MAX(n.confirmed_at) FROM news_signups n
         WHERE n.site_id = a.site_id AND n.answer_id = a.id) AS confirmedAt
       FROM form_answers a WHERE a.id = ?1 AND a.site_id = ?2`
    )
    .bind(answerId, siteId)
    .first<{ answers: string; confirmedAt: string | null }>();
  if (!row) return null;
  const email = (JSON.parse(row.answers) as FormAnswer[]).find(
    (one) => one.type === 'email'
  )?.value;
  return typeof email === 'string'
    ? { email, confirmedAt: row.confirmedAt }
    : null;
}

/** Writes a sign-up down and sends it on right away. Never throws. */
export async function sendSignup(
  db: D1Database,
  settings: ToolSettings,
  siteId: string,
  answerId: string
) {
  try {
    // One clock for both, or a send written a moment after `now` isn't due yet.
    const ids = await queueSignup(db, siteId, answerId, settings.now?.());
    if (ids.length) await sendSignups(db, settings, { ids });
  } catch (error) {
    console.error(
      'email-tool-send-failed',
      error instanceof Error ? error.name : 'unknown'
    );
  }
}

/** Forgets sends older than KEEP_SENDS_DAYS, whatever came of them. */
export async function clearOldSignupSends(db: D1Database, now = new Date()) {
  const { meta } = await db
    .prepare('DELETE FROM email_tool_sends WHERE made_at < ?1')
    .bind(new Date(now.getTime() - KEEP_SENDS_DAYS * DAY).toISOString())
    .run();
  return meta.changes;
}

/** In EMAIL_TOOLS' order, for the screen. */
export const inOrder = (connections: readonly EmailConnection[]) =>
  EMAIL_TOOLS.flatMap(({ id }) => connections.filter((one) => one.tool === id));
