/*
 * The tables behind emails to buyers (#279, migration 0065): who said yes,
 * who asked to stop, each email and how far it got. Every read and write
 * is for one site the caller has already checked access to; only the stop
 * page works from a code in an email. No address is ever written here.
 */
import type { D1Database } from '@cloudflare/workers-types';
import {
  DAY_MS,
  EMAILS_PER_DAY,
  EMAILS_PER_MONTH,
  isStopCode,
  MONTH_MS,
  newStopCode,
  type BuyerEmailDraft,
  type NewsPerson,
  type NewsYes,
  UNDO_MS,
} from './buyer-emails.ts';
import { NEWS_CONSENT } from './buyer-news.ts';
import { sellerPart } from './db.ts';

export type BuyerEmailStatus =
  'queued' | 'sending' | 'sent' | 'cancelled' | 'stopped';

/** An email in the page's list, with how many copies stand where. */
export interface BuyerEmailRow {
  id: string;
  subject: string;
  body: string;
  itemId: string | null;
  status: BuyerEmailStatus;
  createdAt: string;
  sendAfter: string;
  people: number;
  sent: number;
  waiting: number;
}

/** Why an email wasn't queued. */
export type QueueRefusal = 'day' | 'month' | 'nobody';

/** Emails that count toward a page's limits: all but one undone in time. */
const COUNTED = `site_id = ?1 AND status != 'cancelled' AND created_at > ?2`;

export function buyerEmailStore(selling: D1Database, siteId: string) {
  const counted = async (since: Date) =>
    (
      await selling
        .prepare(`SELECT COUNT(*) AS n FROM buyer_emails WHERE ${COUNTED}`)
        .bind(siteId, since.toISOString())
        .first<{ n: number }>()
    )?.n ?? 0;

  /** The limit a new email would break now, or null when it may go. */
  const limitHit = async (now: Date): Promise<'day' | 'month' | null> => {
    if ((await counted(new Date(now.getTime() - DAY_MS))) >= EMAILS_PER_DAY)
      return 'day';
    if ((await counted(new Date(now.getTime() - MONTH_MS))) >= EMAILS_PER_MONTH)
      return 'month';
    return null;
  };

  return {
    limitHit,

    /** Every yes on the page. */
    yeses: async (): Promise<NewsYes[]> =>
      (
        await selling
          .prepare(
            `SELECT order_id AS orderId, consented_at AS at
             FROM buyer_consents WHERE site_id = ?1 AND kind = ?2`
          )
          .bind(siteId, NEWS_CONSENT)
          .all<NewsYes>()
      ).results,

    /** When each address (by its hash) asked this page to stop. */
    stops: async (): Promise<Map<string, string>> =>
      new Map(
        (
          await selling
            .prepare(
              `SELECT email_key AS key, stopped_at AS at
               FROM buyer_email_stops WHERE site_id = ?1`
            )
            .bind(siteId)
            .all<{ key: string; at: string }>()
        ).results.map((one) => [one.key, one.at])
      ),

    /** The page's latest emails, newest first. */
    list: async (limit = 20): Promise<BuyerEmailRow[]> =>
      (
        await selling
          .prepare(
            `SELECT e.id, e.subject, e.body, e.item_id AS itemId, e.status,
             e.created_at AS createdAt, e.send_after AS sendAfter,
             COUNT(r.id) AS people,
             COALESCE(SUM(r.status = 'sent'), 0) AS sent,
             COALESCE(SUM(r.status = 'waiting'), 0) AS waiting
             FROM buyer_emails e
             LEFT JOIN buyer_email_recipients r ON r.email_id = e.id
             WHERE e.site_id = ?1
             GROUP BY e.id ORDER BY e.created_at DESC LIMIT ?2`
          )
          .bind(siteId, limit)
          .all<BuyerEmailRow>()
      ).results,

    /**
     * Queues an email to these people, or says why not. The limits are
     * checked inside the write, so two presses at once queue one.
     */
    queue: async (
      given: {
        sentBy: string;
        /** Whose buyers these are (sellerForRow). */
        sellerId: string | null;
        seller: string;
        email: BuyerEmailDraft;
        itemId: string | null;
        /** Who it was written for. */
        audience: 'everyone' | 'signups' | 'product';
        people: readonly NewsPerson[];
      },
      now = new Date()
    ): Promise<{ id: string } | { refused: QueueRefusal }> => {
      if (!given.people.length) return { refused: 'nobody' };
      const id = crypto.randomUUID();
      const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
      const copies = given.people.map((person) => ({
        code: newStopCode(),
        order: person.orderId,
        yes: person.yesAt,
        person: person.signup ? 'signup' : 'order',
      }));
      const seller = await sellerPart(selling, given.sellerId, 15);
      const copySeller = await sellerPart(selling, given.sellerId, 4);
      const [added] = await selling.batch([
        selling
          .prepare(
            `INSERT INTO buyer_emails (id, site_id, sent_by, seller_name,
             subject, body, item_id, created_at, send_after,
             audience${seller.column})
             SELECT ?4, ?1, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?14${seller.value}
             WHERE (SELECT COUNT(*) FROM buyer_emails WHERE ${COUNTED}) < ?12
             AND (SELECT COUNT(*) FROM buyer_emails WHERE site_id = ?1
               AND status != 'cancelled' AND created_at > ?3) < ?13`
          )
          .bind(
            siteId,
            ago(DAY_MS),
            ago(MONTH_MS),
            id,
            given.sentBy,
            given.seller.slice(0, 200),
            given.email.subject,
            given.email.body,
            given.itemId,
            now.toISOString(),
            new Date(now.getTime() + UNDO_MS).toISOString(),
            EMAILS_PER_DAY,
            EMAILS_PER_MONTH,
            given.audience,
            ...seller.bind
          ),
        selling
          .prepare(
            `INSERT INTO buyer_email_recipients
             (id, email_id, site_id, order_id, yes_at,
              person${copySeller.column})
             SELECT json_extract(value, '$.code'), ?2, ?1,
             json_extract(value, '$.order'), json_extract(value, '$.yes'),
             json_extract(value, '$.person')${copySeller.value}
             FROM json_each(?3)
             WHERE EXISTS (SELECT 1 FROM buyer_emails WHERE id = ?2)`
          )
          .bind(siteId, id, JSON.stringify(copies), ...copySeller.bind),
      ]);
      if (added.meta.changes > 0) return { id };
      return { refused: (await limitHit(now)) ?? 'day' };
    },

    /**
     * Stops an email: whole when nothing went yet, else what's left of it.
     * False when it had already finished, or isn't this page's.
     */
    stop: async (id: string, now = new Date()): Promise<boolean> => {
      const [ended] = await selling.batch([
        selling
          .prepare(
            `UPDATE buyer_emails SET finished_at = ?3,
             status = CASE WHEN EXISTS (SELECT 1 FROM buyer_email_recipients
               WHERE email_id = ?2 AND (status = 'sent' OR tries > 0))
               THEN 'stopped' ELSE 'cancelled' END
             WHERE id = ?2 AND site_id = ?1
             AND status IN ('queued', 'sending')`
          )
          .bind(siteId, id, now.toISOString()),
        selling
          .prepare(
            `UPDATE buyer_email_recipients SET status = 'skipped'
             WHERE email_id = ?2 AND site_id = ?1 AND status = 'waiting'`
          )
          .bind(siteId, id),
      ]);
      return ended.meta.changes > 0;
    },
  };
}

/** Every email with a stop link: news, and the reminders (0104). */
const SENT_WITH_CODE = `(SELECT r.id, r.site_id, r.email_key, r.yes_at,
     e.seller_name, CASE r.person WHEN 'signup' THEN r.order_id END AS signup_id
     FROM buyer_email_recipients r
     JOIN buyer_emails e ON e.id = r.email_id WHERE r.id = ?1
   UNION ALL
   SELECT id, site_id, email_key, asked_at, seller_name, NULL
     FROM checkout_reminders WHERE id = ?1)`;

/**
 * Which page's emails a stop link is for; null for one we never sent. A
 * sign-up's copy named the seller as `signupSeller` has them.
 */
export async function stopLinkSite(selling: D1Database, code: string) {
  if (!isStopCode(code)) return null;
  return selling
    .prepare(
      `SELECT r.seller_name AS seller, r.signup_id AS signupId, EXISTS (
         SELECT 1 FROM buyer_email_stops s WHERE s.site_id = r.site_id
         AND s.email_key = r.email_key AND s.stopped_at >= r.yes_at
       ) AS stopped
       FROM ${SENT_WITH_CODE} r WHERE r.email_key IS NOT NULL`
    )
    .bind(code)
    .first<{ seller: string; signupId: string | null; stopped: 0 | 1 }>();
}

/**
 * Ends one buyer's emails from the page that sent this copy. True once
 * they're stopped, now or before; false for a code we never sent.
 */
export async function stopEmails(
  selling: D1Database,
  code: string,
  now = new Date()
): Promise<boolean> {
  return (await stopPerson(selling, code, now)) !== null;
}

/** The same, giving the page and the address's hash they were stopped by. */
export async function stopPerson(
  selling: D1Database,
  code: string,
  now = new Date()
): Promise<{ siteId: string; key: string } | null> {
  if (!isStopCode(code)) return null;
  return selling
    .prepare(
      `INSERT INTO buyer_email_stops (site_id, email_key, stopped_at)
       SELECT site_id, email_key, ?2 FROM ${SENT_WITH_CODE} r
       WHERE email_key IS NOT NULL
       ON CONFLICT (site_id, email_key)
       DO UPDATE SET stopped_at = max(stopped_at, excluded.stopped_at)
       RETURNING site_id AS siteId, email_key AS key`
    )
    .bind(code, now.toISOString())
    .first<{ siteId: string; key: string }>();
}
