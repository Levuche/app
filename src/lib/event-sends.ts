/*
 * Events a page sends to its owner's other apps (docs/SITES.md, "Events to
 * other apps"): the owner or an admin gives an address, such as one from
 * Zapier or Make, and picks the events it gets. Each is a signed POST.
 *
 * Signed as the open Standard Webhooks way does it, so ready-made code can
 * check it: `webhook-id`, `webhook-timestamp` and `webhook-signature`
 * (`v1,` and the base64 HMAC-SHA256 of "id.timestamp.body"). An app that
 * can't check a signature without code gets the address's secret along with
 * each event instead, in a header (`checkBy`, event-checks.ts).
 *
 * A send is written down first (event_sends), tried at once, then again by
 * the sites Worker's five-minute timer for about a day (RETRY_AFTER). What's
 * kept is ids and states: an answer's words are read when it's sent, and a
 * buyer is never named (docs/SELLING.md).
 *
 * Every page has it, on dev and in production. Plain functions with the
 * database and `fetch` passed in, so both Workers and node's tests use them.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { FormAnswer } from '@levuche/ui';
import { type CheckBy, secretHeader } from './event-checks.ts';
import { siteAddress } from './handle.ts';
import { canFetchLink } from './link-details.ts';

/** What can be sent, in the order the screen lists it, with its words. */
export const EVENTS = {
  'form.answered': 'Someone answers a form or writes to you',
  'subscriber.added': 'Someone signs up to your newsletter',
  'order.paid': 'Something is sold',
  'order.refunded': 'An order is refunded',
  'order.disputed': 'A buyer disputes a payment, or that ends',
  'order.sent': 'An order is marked sent',
  'payout.paid': 'Money reaches your bank',
  'payout.failed': 'Money can’t reach your bank',
  'page.published': 'The page is published',
  'page.offline': 'The page goes offline',
  'page.online': 'The page is back online',
  'report.weekly': 'Your page’s week, on Mondays',
  'report.monthly': 'Your page’s month, on the 1st',
} as const;
export type EventName = keyof typeof EVENTS;
/** The one Send a test sends; never one to pick. */
export const TEST_EVENT = 'test';

export const isEventName = (value: unknown): value is EventName =>
  typeof value === 'string' && Object.hasOwn(EVENTS, value);

/** The most addresses one page keeps, for now; ONE_ADDRESS says it. */
export const MAX_ADDRESSES = 1;
/** What a page that has its address reads. */
export const ONE_ADDRESS =
  'A page can send events to one address for now. To use another, remove this one first.';
/** The most tests one page sends in an hour. */
export const TESTS_PER_HOUR = 20;
/** How long the other app has to answer. */
export const SEND_MS = 5_000;
/** Minutes to wait after each try that failed; after the last, it's given up. */
export const RETRY_AFTER = [5, 30, 120, 480, 960] as const;
/** An address that has only failed for this many days is stopped. */
export const PAUSE_AFTER_DAYS = 3;
/** How many days a send stays on the list. */
export const KEEP_SENDS_DAYS = 30;

const MINUTE = 60_000;
const DAY = 86_400_000;
/** While one Worker sends it, no other picks it up. */
const LEASE = 5 * MINUTE;
const AT_ONCE = 8;
const SECRET_START = 'whsec_';

/** One address as the screen shows it: never with its whole secret. */
export interface EventAddress {
  id: string;
  url: string;
  events: EventName[];
  checkBy: CheckBy;
  /** The end of its secret, to compare with the one the other app has. */
  secretEnd: string;
  secretAt: string;
  /** Its newest event that went or didn't, if any; never one on its way. */
  last: { state: 'sent' | 'failed'; answer: number | null; at: string } | null;
  madeAt: string;
  failingSince: string | null;
  pausedAt: string | null;
}

export interface EventSend {
  id: string;
  addressId: string;
  event: string;
  madeAt: string;
  state: 'waiting' | 'sent' | 'failed' | 'gone';
  tries: number;
  answer: number | null;
}

/** An address as typed: https, on the open web, with no sign-in in it. */
export function cleanSendUrl(typed: string): string | null {
  const url = typed.trim();
  if (url.length > 2000 || !/^https:\/\//i.test(url) || !canFetchLink(url))
    return null;
  const parsed = new URL(url);
  parsed.hash = '';
  return parsed.toString();
}

/** The events a form ticked, each once, in EVENTS' order. */
export const pickedEvents = (values: readonly unknown[]) =>
  (Object.keys(EVENTS) as EventName[]).filter((name) => values.includes(name));

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

export const makeSecret = () =>
  SECRET_START + base64(crypto.getRandomValues(new Uint8Array(24)));

/** The signature header for one send. */
export async function signature(
  secret: string,
  id: string,
  timestamp: number,
  body: string
) {
  const raw = Uint8Array.from(atob(secret.slice(SECRET_START.length)), (c) =>
    c.charCodeAt(0)
  );
  const key = await crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signed = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`)
  );
  return `v1,${base64(new Uint8Array(signed))}`;
}

type AddressRow = Omit<EventAddress, 'events' | 'last'> & {
  events: string;
  last: string | null;
};

/** A page's addresses. Only with a site getSite() answered. */
export function eventAddresses(
  db: D1Database,
  siteId: string,
  /** Tests fill it with more, as the sends take any number. */
  most = MAX_ADDRESSES
) {
  return {
    async list(): Promise<EventAddress[]> {
      const { results } = await db
        .prepare(
          `SELECT a.id, a.url, a.events, a.check_by AS checkBy,
             substr(a.secret, -4) AS secretEnd,
             COALESCE(a.secret_at, a.made_at) AS secretAt,
             a.made_at AS madeAt, a.failing_since AS failingSince,
             a.paused_at AS pausedAt,
             (SELECT json_object('state', s.state, 'answer', s.answer,
                'at', s.done_at)
              FROM event_sends s WHERE s.site_id = a.site_id
                AND s.address_id = a.id AND s.state IN ('sent', 'failed')
              ORDER BY s.done_at DESC, s.id LIMIT 1) AS last
           FROM event_addresses a WHERE a.site_id = ?1
           ORDER BY a.made_at, a.id`
        )
        .bind(siteId)
        .all<AddressRow>();
      return results.map((row) => ({
        ...row,
        events: pickedEvents(JSON.parse(row.events) as unknown[]),
        last: row.last
          ? (JSON.parse(row.last) as NonNullable<EventAddress['last']>)
          : null,
      }));
    },

    /** Adds one, and gives its secret: the only time it's shown. */
    async add(
      url: string,
      events: readonly EventName[],
      by: string,
      now = new Date(),
      checkBy: CheckBy = 'signature'
    ): Promise<{ id: string; secret: string } | 'too-many' | 'there'> {
      const id = crypto.randomUUID();
      const secret = makeSecret();
      // Counted in the same statement, so two tabs can't go past the limit.
      const { meta } = await db
        .prepare(
          `INSERT INTO event_addresses
             (id, site_id, url, secret, events, made_by, made_at, secret_at,
              check_by)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?9
           WHERE (SELECT COUNT(*) FROM event_addresses WHERE site_id = ?2) < ?8
           ON CONFLICT (site_id, url) DO NOTHING`
        )
        .bind(
          id,
          siteId,
          url,
          secret,
          JSON.stringify(events),
          by,
          now.toISOString(),
          most,
          checkBy
        )
        .run();
      if (meta.changes > 0) return { id, secret };
      const there = await db
        .prepare(
          'SELECT 1 AS yes FROM event_addresses WHERE site_id = ?1 AND url = ?2'
        )
        .bind(siteId, url)
        .first();
      return there ? 'there' : 'too-many';
    },

    async setEvents(id: string, events: readonly EventName[]) {
      const { meta } = await db
        .prepare(
          'UPDATE event_addresses SET events = ?3 WHERE id = ?1 AND site_id = ?2'
        )
        .bind(id, siteId, JSON.stringify(events))
        .run();
      return meta.changes > 0;
    },

    /**
     * Makes a new secret, and says how the other app checks it; the old one
     * stops at once. Gives it, and its address: the only time it's shown.
     */
    async newSecret(
      id: string,
      checkBy: CheckBy,
      now = new Date()
    ): Promise<{ secret: string; url: string } | null> {
      const secret = makeSecret();
      const there = await db
        .prepare(
          `UPDATE event_addresses SET secret = ?3, secret_at = ?4, check_by = ?5
           WHERE id = ?1 AND site_id = ?2 RETURNING url`
        )
        .bind(id, siteId, secret, now.toISOString(), checkBy)
        .first<{ url: string }>();
      return there && { secret, url: there.url };
    },

    /** Starts a stopped address again; events from meanwhile aren't sent. */
    async resume(id: string) {
      const { meta } = await db
        .prepare(
          `UPDATE event_addresses
           SET paused_at = NULL, failing_since = NULL, told_at = NULL
           WHERE id = ?1 AND site_id = ?2`
        )
        .bind(id, siteId)
        .run();
      return meta.changes > 0;
    },

    /** Removes one, and what it still had to send. */
    async remove(id: string) {
      const [, { meta }] = await db.batch([
        db
          .prepare(
            'DELETE FROM event_sends WHERE address_id = ?1 AND site_id = ?2'
          )
          .bind(id, siteId),
        db
          .prepare('DELETE FROM event_addresses WHERE id = ?1 AND site_id = ?2')
          .bind(id, siteId),
      ]);
      return meta.changes > 0;
    },

    /** The last sends, newest first. */
    async sends(limit = 20): Promise<EventSend[]> {
      const { results } = await db
        .prepare(
          `SELECT id, address_id AS addressId, event, made_at AS madeAt, state,
             tries, answer
           FROM event_sends WHERE site_id = ?1
           ORDER BY made_at DESC, id LIMIT ?2`
        )
        .bind(siteId, limit)
        .all<EventSend>();
      return results;
    },

    /** What the other app answered to one send; 0 when it didn't. */
    async answerTo(id: string): Promise<number> {
      const send = await db
        .prepare(
          'SELECT answer FROM event_sends WHERE id = ?1 AND site_id = ?2'
        )
        .bind(id, siteId)
        .first<{ answer: number | null }>();
      return send?.answer ?? 0;
    },

    /** Puts one that was given up on back in line, with all its tries. */
    async again(id: string, now = new Date()) {
      const { meta } = await db
        .prepare(
          `UPDATE event_sends SET state = 'waiting', tries = 0, next_at = ?3,
             done_at = NULL
           WHERE id = ?1 AND site_id = ?2 AND state = 'failed'`
        )
        .bind(id, siteId, now.toISOString())
        .run();
      return meta.changes > 0;
    },

    /** A send to try the address with, or null past TESTS_PER_HOUR. */
    async test(id: string, now = new Date()): Promise<string | null> {
      const send = crypto.randomUUID();
      const { meta } = await db
        .prepare(
          `INSERT INTO event_sends
             (id, address_id, site_id, event, subject, data, made_at, next_at)
           SELECT ?1, a.id, a.site_id, ?4, ?1, '{}', ?5, ?5
           FROM event_addresses a WHERE a.id = ?2 AND a.site_id = ?3
             AND (SELECT COUNT(*) FROM event_sends WHERE site_id = ?3
                  AND event = ?4 AND made_at > ?6) < ?7`
        )
        .bind(
          send,
          id,
          siteId,
          TEST_EVENT,
          now.toISOString(),
          new Date(now.getTime() - 60 * MINUTE).toISOString(),
          TESTS_PER_HOUR
        )
        .run();
      return meta.changes > 0 ? send : null;
    },
  };
}

/**
 * Writes an event down for each of the page's addresses that asked for it.
 * Gives the sends' ids, to try them at once (sendDue); none when nobody
 * asked, or the same event already came. `data` holds ids and states only.
 */
export async function queueEvent(
  db: D1Database,
  siteId: string,
  event: EventName,
  subject: string,
  data: Record<string, string | number | null> = {},
  now = new Date()
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT id FROM event_addresses WHERE site_id = ?1 AND paused_at IS NULL
       AND EXISTS (SELECT 1 FROM json_each(events) WHERE value = ?2)`
    )
    .bind(siteId, event)
    .all<{ id: string }>();
  if (!results.length) return [];
  const at = now.toISOString();
  const sends = results.map((address) => ({
    id: crypto.randomUUID(),
    address: address.id,
  }));
  const written = await db.batch(
    sends.map((send) =>
      db
        .prepare(
          `INSERT INTO event_sends
             (id, address_id, site_id, event, subject, data, made_at, next_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
           ON CONFLICT (address_id, event, subject) DO NOTHING`
        )
        .bind(
          send.id,
          send.address,
          siteId,
          event,
          subject,
          JSON.stringify(data),
          at
        )
    )
  );
  return sends
    .filter((_, at) => written[at].meta.changes > 0)
    .map(({ id }) => id);
}

interface Due {
  id: string;
  addressId: string;
  siteId: string;
  event: string;
  subject: string;
  data: string;
  madeAt: string;
  tries: number;
}

export interface SendSettings {
  /** The app's address, without a trailing slash, for the link in each. */
  appUrl: string;
  /** Where a page lives: siteAddress, unless the Worker knows better. */
  addressOf?: (handle: string) => string;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

export interface SendRun {
  sent: number;
  failed: number;
}

/**
 * Sends what's due: the sends named, or up to `limit` of everyone's. Each is
 * taken with one statement that also moves its next try ahead, so the timer
 * and the request that made it never send it twice.
 */
export async function sendDue(
  db: D1Database,
  settings: SendSettings,
  { ids, limit = 80 }: { ids?: readonly string[]; limit?: number } = {}
): Promise<SendRun> {
  const run: SendRun = { sent: 0, failed: 0 };
  if (ids && !ids.length) return run;
  const now = (settings.now ?? (() => new Date()))();
  const { results } = await db
    .prepare(
      `UPDATE event_sends SET tries = tries + 1, next_at = ?2
       WHERE id IN (
         SELECT s.id FROM event_sends s
         JOIN event_addresses a ON a.id = s.address_id
         WHERE s.state = 'waiting' AND s.next_at <= ?1 AND a.paused_at IS NULL
         AND (?3 IS NULL OR s.id IN (SELECT value FROM json_each(?3)))
         ORDER BY s.next_at LIMIT ?4
       ) AND state = 'waiting'
       RETURNING id, address_id AS addressId, site_id AS siteId, event,
         subject, data, made_at AS madeAt, tries`
    )
    .bind(
      now.toISOString(),
      new Date(now.getTime() + LEASE).toISOString(),
      ids ? JSON.stringify(ids) : null,
      limit
    )
    .all<Due>();
  for (let at = 0; at < results.length; at += AT_ONCE)
    await Promise.all(
      results.slice(at, at + AT_ONCE).map(async (due) => {
        // One that breaks waits for its next try; the others go on.
        try {
          const outcome = await sendOne(db, settings, due, now);
          if (outcome === 'sent') run.sent += 1;
          else if (outcome !== 'gone') run.failed += 1;
        } catch (error) {
          run.failed += 1;
          console.error(
            'event-send-failed',
            error instanceof Error ? error.name : 'unknown'
          );
        }
      })
    );
  return run;
}

/** What a send says, or null when what it was about is gone. */
async function bodyOf(
  db: D1Database,
  due: Due,
  site: { handle: string; workspaceId: string },
  { appUrl, addressOf = siteAddress }: SendSettings
) {
  const app = `${appUrl.replace(/\/+$/, '')}/sites/${site.workspaceId}`;
  let data = JSON.parse(due.data) as Record<string, unknown>;
  let link = app;
  if (due.event === 'form.answered' || due.event === 'subscriber.added') {
    const row = await db
      .prepare(
        `SELECT answers, page_path AS path, block_id AS section
         FROM form_answers WHERE id = ?1 AND site_id = ?2`
      )
      .bind(due.subject, due.siteId)
      .first<{ answers: string; path: string; section: string }>();
    if (!row) return null;
    data = {
      ...answerData(JSON.parse(row.answers) as FormAnswer[]),
      page_path: row.path,
      section_id: row.section,
    };
    link = `${app}/answers`;
  } else if (due.event.startsWith('order.')) link = `${app}/selling/orders`;
  else if (due.event.startsWith('payout.')) link = `${app}/selling/payouts`;
  else if (due.event.startsWith('report.')) link = `${app}/stats`;
  else if (due.event === TEST_EVENT)
    data = { message: 'This is a test from Levuche. It works.' };
  return JSON.stringify({
    id: due.id,
    event: due.event,
    sent_at: due.madeAt,
    page: addressOf(site.handle),
    link,
    data,
  });
}

/**
 * A visitor's answers, twice over: one line each in order, and by question,
 * which is what Zapier and Make let people pick from. The email and name
 * have a place of their own.
 */
export function answerData(answers: readonly FormAnswer[]) {
  const fields: Record<string, unknown> = {};
  for (const answer of answers) {
    const name = answer.label.trim() || answer.type;
    // Two questions with one name: the second is "Name (2)".
    let key = name;
    for (let n = 2; Object.hasOwn(fields, key); n += 1) key = `${name} (${n})`;
    Object.defineProperty(fields, key, {
      value: answer.value,
      enumerable: true,
    });
  }
  const email = answers.find((one) => one.type === 'email')?.value;
  const name = answers.find((one) => /^name$/i.test(one.label.trim()))?.value;
  return {
    ...(typeof email === 'string' ? { email } : {}),
    ...(typeof name === 'string' ? { name } : {}),
    fields,
    answers: answers.map(({ label, type, value }) => ({
      question: label,
      type,
      value,
    })),
  };
}

type Outcome = 'sent' | 'failed' | 'gone';

async function sendOne(
  db: D1Database,
  settings: SendSettings,
  due: Due,
  now: Date
): Promise<Outcome> {
  const row = await db
    .prepare(
      `SELECT a.url, a.secret, a.check_by AS checkBy,
         a.failing_since AS failingSince,
         s.workspace_id AS workspaceId, s.status,
         (SELECT h.handle FROM handles h WHERE h.site_id = s.id
          AND h.kind = 'site') AS handle
       FROM event_addresses a JOIN sites s ON s.id = a.site_id
       WHERE a.id = ?1`
    )
    .bind(due.addressId)
    .first<{
      url: string;
      secret: string;
      checkBy: CheckBy;
      failingSince: string | null;
      workspaceId: string;
      status: string;
      handle: string | null;
    }>();
  const finish = (state: string, answer: number | null, next?: Date) =>
    db
      .prepare(
        `UPDATE event_sends SET state = ?2, answer = ?3,
           next_at = COALESCE(?4, next_at),
           done_at = CASE WHEN ?2 = 'waiting' THEN NULL ELSE ?5 END
         WHERE id = ?1 AND state = 'waiting'`
      )
      .bind(
        due.id,
        state,
        answer,
        next?.toISOString() ?? null,
        now.toISOString()
      );
  const body =
    row?.handle && row.status !== 'deleted'
      ? await bodyOf(
          db,
          due,
          { handle: row.handle, workspaceId: row.workspaceId },
          settings
        )
      : null;
  if (!row || !body) {
    await finish('gone', null).run();
    return 'gone';
  }
  const answer = await post(row, due.id, body, now, settings.fetchFn ?? fetch);
  if (answer >= 200 && answer < 300) {
    await db.batch([
      finish('sent', answer),
      db
        .prepare(
          `UPDATE event_addresses SET failing_since = NULL
           WHERE id = ?1 AND failing_since IS NOT NULL`
        )
        .bind(due.addressId),
    ]);
    return 'sent';
  }
  // A test says how it went at once, and is never tried again.
  const wait =
    due.event === TEST_EVENT || answer === 410
      ? undefined
      : RETRY_AFTER[due.tries - 1];
  if (wait !== undefined) {
    await finish(
      'waiting',
      answer,
      new Date(now.getTime() + wait * MINUTE)
    ).run();
    return 'failed';
  }
  await finish('failed', answer).run();
  if (due.event === TEST_EVENT) return 'failed';
  // Gone for good (410, as a Zap that was switched off answers), or nothing
  // but failures for days: the address is stopped, and the timer emails the
  // owner and admins (event-send-run.ts).
  const since = row.failingSince ?? now.toISOString();
  const stop =
    answer === 410 ||
    now.getTime() - Date.parse(since) >= PAUSE_AFTER_DAYS * DAY;
  await db
    .prepare(
      `UPDATE event_addresses SET failing_since = COALESCE(failing_since, ?2),
         paused_at = CASE WHEN ?3 THEN ?2 ELSE paused_at END
       WHERE id = ?1 AND paused_at IS NULL`
    )
    .bind(due.addressId, now.toISOString(), stop ? 1 : 0)
    .run();
  return 'failed';
}

/** Posts it, and gives the status answered; 0 for no answer. Never throws. */
async function post(
  to: { url: string; secret: string; checkBy: CheckBy },
  id: string,
  body: string,
  now: Date,
  fetchFn: typeof fetch
): Promise<number> {
  // Checked again at each send, and no redirect is followed: it can only
  // ever reach the open web.
  if (cleanSendUrl(to.url) === null) return 0;
  const timestamp = Math.floor(now.getTime() / 1000);
  try {
    const response = await fetchFn(to.url, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'LevucheEvents/1.0',
        'webhook-id': id,
        'webhook-timestamp': String(timestamp),
        'webhook-signature': await signature(to.secret, id, timestamp, body),
        ...(to.checkBy === 'secret'
          ? { [secretHeader(to.url)]: to.secret }
          : {}),
      },
      body,
      signal: AbortSignal.timeout(SEND_MS),
    });
    await response.body?.cancel().catch(() => {});
    return response.status;
  } catch {
    return 0;
  }
}

/** Writes an event down and sends it right away. Never throws. */
export async function sendEvent(
  db: D1Database,
  settings: SendSettings,
  siteId: string,
  event: EventName,
  subject: string,
  data?: Record<string, string | number | null>
) {
  try {
    // One clock for both, or a send written a moment after `now` isn't due yet.
    const now = settings.now?.();
    const ids = await queueEvent(db, siteId, event, subject, data, now);
    if (ids.length) await sendDue(db, settings, { ids });
  } catch (error) {
    console.error(
      'event-send-failed',
      error instanceof Error ? error.name : 'unknown'
    );
  }
}

/** Forgets sends older than KEEP_SENDS_DAYS, whatever came of them. */
export async function clearOldSends(db: D1Database, now = new Date()) {
  const { meta } = await db
    .prepare('DELETE FROM event_sends WHERE made_at < ?1')
    .bind(new Date(now.getTime() - KEEP_SENDS_DAYS * DAY).toISOString())
    .run();
  return meta.changes;
}
