/*
 * One reminder of a checkout left unpaid (#279), sent by the sites Worker's
 * five-minute job (sites/src/worker.ts) a day after a buyer ticked "email me
 * one reminder" (buyer-news.ts) and went on to pay. Relative imports only,
 * for the Worker and node's tests.
 *
 * Only that tick starts one. When it's due, the order is read again from
 * Buildbase and nothing goes unless it's still unpaid and its checkout has
 * ended, the buyer paid this seller for nothing since, never bought this
 * product, hasn't asked the page to stop, and got no reminder from the page
 * in 30 days. The page has to be live, may sell, still have the product on
 * sale in that section, and have a contact email and a postal address.
 *
 * Buildbase has reminders of its own (`checkout.abandoned`), whose link makes
 * the same checkout again. They aren't used: a link to our own buy page
 * shows today's price and policies, and asks again what a buyer agrees to.
 *
 * No address is kept or logged: `checkout_reminders` has its hash alone.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { readSellerContact } from '../seller-contact.ts';
import { askToSend, type EmailConfig } from '../transactional-email.ts';
import {
  outcomeOf,
  parsedLegal,
  readOrder,
  type Outcome,
  sentToday,
} from './buyer-email-run.ts';
import {
  DAY_MS,
  emailKeyOf,
  newStopCode,
  oneClickPath,
  reminderMessage,
  RETRY_WITHIN_MS,
  TOO_OLD_MS,
  TRIES_MAX,
} from './buyer-emails.ts';
import { REMINDER_CONSENT } from './buyer-news.ts';
import { sellingDb, type SellingEnv } from './db.ts';
import { standingOf } from './order.ts';
import { readKillSwitch } from './switches.ts';

/** How long after the tick the reminder goes. */
export const REMIND_AFTER_MS = DAY_MS;
/** One address gets one reminder from a page in this long. */
export const REMIND_AGAIN_MS = 30 * DAY_MS;
/** Reminders looked at in one run of the five-minute job. */
export const REMINDERS_A_RUN = 20;

export interface ReminderRun {
  /** BUYER_EMAILS and SELLING are both on for this deploy. */
  on: boolean;
  config: EmailConfig | null;
  appUrl: string;
  /** Emails in a UTC day over every page, news included (appPerDay). */
  perDay: number;
  /** A page's own address, with no slash at the end. */
  pageBase: (handle: string) => string;
  /** Buildbase here takes an unsubscribe address (mailFromSellerOn). */
  oneClick?: boolean;
  now?: Date;
  fetchFn?: typeof fetch;
}

export interface ReminderResult {
  sent: number;
  skipped: number;
  failed: number;
  ended?: string;
}

/** `wait`: its payment page is still open, so it's looked at again. */
type Reminded = Outcome | { as: 'wait' };

interface Due {
  orderId: string;
  siteId: string;
  blockId: string;
  itemId: string;
  askedAt: string;
  id: string | null;
  tries: number | null;
  at: string | null;
}

interface Page {
  siteId: string;
  workspaceId: string;
  handle: string;
  legal: string;
}

const TIMEOUT_MS = 10_000;

export async function runCheckoutReminders(
  env: SellingEnv,
  settings: ReminderRun
): Promise<ReminderResult> {
  const result: ReminderResult = { sent: 0, skipped: 0, failed: 0 };
  try {
    return await run(env, settings, result);
  } catch (error) {
    console.error(
      'checkout-reminders-failed',
      error instanceof Error ? error.name : 'unknown'
    );
    return { ...result, ended: 'unexpected' };
  }
}

async function run(
  env: SellingEnv,
  settings: ReminderRun,
  result: ReminderResult
): Promise<ReminderResult> {
  const { on, config, now = new Date(), fetchFn = fetch } = settings;
  if (!on) return { ...result, ended: 'off' };
  if (!config) return { ...result, ended: 'no-key' };
  if (!(await readKillSwitch(env.DB)))
    return { ...result, ended: 'kill-switch' };
  const selling = sellingDb(env);
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const at = now.toISOString();
  const { results: due } = await selling
    .prepare(
      `SELECT c.order_id AS orderId, c.site_id AS siteId,
       c.block_id AS blockId, c.item_id AS itemId, c.consented_at AS askedAt,
       r.id, r.tries, r.at
       FROM buyer_consents c
       LEFT JOIN checkout_reminders r ON r.order_id = c.order_id
       WHERE c.kind = '${REMINDER_CONSENT}'
       AND c.consented_at <= ?1 AND c.consented_at > ?2
       AND (r.status IS NULL OR r.status = 'waiting')
       ORDER BY COALESCE(r.at, ''), c.consented_at LIMIT ?3`
    )
    .bind(
      ago(REMIND_AFTER_MS),
      ago(REMIND_AFTER_MS + TOO_OLD_MS),
      REMINDERS_A_RUN
    )
    .all<Due>();
  if (!due.length) return result;
  let room = settings.perDay - (await sentToday(selling, at));
  if (room <= 0) return { ...result, ended: 'day-limit' };
  const pages = await pagesOf(env.DB, due);

  for (const one of due) {
    if (room <= 0) break;
    const id = one.id ?? newStopCode();
    if (!(await claim(selling, one, id, at))) continue;
    const page = pages.get(one.siteId);
    const outcome: Reminded = page
      ? await remind(one, id, page)
      : { as: 'skipped' };
    if (outcome.as === 'end' || outcome.as === 'wait') {
      // Nothing was sent, so it keeps its tries. One that waits goes behind
      // the others.
      await selling
        .prepare(
          'UPDATE checkout_reminders SET tries = ?2, at = ?3 WHERE order_id = ?1'
        )
        .bind(one.orderId, one.tries ?? 0, outcome.as === 'wait' ? at : one.at)
        .run();
      if (outcome.as === 'wait') continue;
      console.error('checkout-reminders-ended', outcome.why);
      return { ...result, ended: outcome.why };
    }
    const status =
      outcome.as !== 'retry'
        ? outcome.as
        : (one.tries ?? 0) + 1 >= TRIES_MAX
          ? 'failed'
          : null;
    if (!status) continue;
    if (status === 'sent') room -= 1;
    result[status] += 1;
    await selling
      .prepare('UPDATE checkout_reminders SET status = ?2 WHERE order_id = ?1')
      .bind(one.orderId, status)
      .run();
  }
  return result;

  async function remind(one: Due, id: string, page: Page): Promise<Reminded> {
    const mail = config as EmailConfig;
    // Its last try may have gone, and Buildbase will soon forget it.
    if (one.tries && one.at && one.at < ago(RETRY_WITHIN_MS))
      return { as: 'failed' };
    const contact = readSellerContact(parsedLegal(page.legal));
    if (!contact?.address) return { as: 'skipped' };
    if (!(await stillOnSale(env.DB, one))) return { as: 'skipped' };
    const read = await readOrder(mail, one.orderId, page.workspaceId, fetchFn);
    if ('as' in read) return read;
    const { order } = read;
    const standing = standingOf(order);
    // Its payment page is still open: the buyer may be on it.
    if (standing === 'confirming') return { as: 'wait' };
    if (standing !== 'not-completed') return { as: 'skipped' };
    const email = text((order.buyer as { email?: unknown } | null)?.email);
    if (!email) return { as: 'skipped' };
    const key = await emailKeyOf(one.siteId, email);
    const no = await selling
      .prepare(
        `SELECT EXISTS (SELECT 1 FROM buyer_email_stops
           WHERE site_id = ?1 AND email_key = ?2 AND stopped_at >= ?3)
         OR EXISTS (SELECT 1 FROM checkout_reminders
           WHERE site_id = ?1 AND email_key = ?2 AND order_id != ?4
           AND status = 'sent' AND at > ?5) AS no`
      )
      .bind(one.siteId, key, one.askedAt, one.orderId, ago(REMIND_AGAIN_MS))
      .first<{ no: 0 | 1 }>();
    if (no?.no) return { as: 'skipped' };
    const bought = await boughtSince(mail, email, one, page, fetchFn);
    if (bought !== false) return bought === true ? { as: 'skipped' } : bought;
    const seller =
      text((order.seller as { displayName?: unknown } | null)?.displayName) ||
      page.handle;
    // Before the send: the stop link must work the moment it arrives.
    await selling
      .prepare(
        `UPDATE checkout_reminders SET email_key = ?2, seller_name = ?3
         WHERE order_id = ?1`
      )
      .bind(one.orderId, key, seller.slice(0, 200))
      .run();
    const lines = Array.isArray(order.lines) ? order.lines : [];
    const message = reminderMessage({
      title: text((lines[0] as { itemTitle?: unknown } | null)?.itemTitle),
      buyHref: `${settings.pageBase(page.handle)}/buy/${encodeURIComponent(one.blockId)}`,
      seller,
      contact: { email: contact.email, address: contact.address },
      appUrl: settings.appUrl,
      handle: page.handle,
      code: id,
    });
    return outcomeOf(
      await askToSend(
        mail,
        {
          to: email,
          ...message,
          ...(settings.oneClick
            ? {
                unsubscribeUrl: `${settings.appUrl.replace(/\/+$/, '')}${oneClickPath(id)}`,
              }
            : {}),
        },
        `checkout-reminder-${id}`,
        fetchFn
      )
    );
  }
}

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

/** The due ones' pages that may send now, by site. */
async function pagesOf(db: D1Database, due: readonly Due[]) {
  const { results } = await db
    .prepare(
      `SELECT s.id AS siteId, s.workspace_id AS workspaceId, h.handle, s.legal
       FROM sites s JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE s.id IN (SELECT value FROM json_each(?1))
       AND s.status = 'live' AND s.selling_allowed = 1`
    )
    .bind(JSON.stringify([...new Set(due.map((one) => one.siteId))]))
    .all<Page>();
  return new Map(results.map((page) => [page.siteId, page]));
}

/** Whether the live version sells the same product in the same section. */
async function stillOnSale(db: D1Database, one: Due) {
  const row = await db
    .prepare(
      `SELECT 1 AS yes FROM sites s
       JOIN version_sales p ON p.site_id = s.id AND p.version = s.live_version
       JOIN sale_confirmations c ON c.id = p.confirmation_id
       WHERE s.id = ?1 AND c.block_id = ?2 AND c.item_id = ?3`
    )
    .bind(one.siteId, one.blockId, one.itemId)
    .first();
  return Boolean(row);
}

/**
 * Whether this email paid the seller for anything since the tick, or for
 * this product ever. Unread is never "no": the reminder waits instead.
 */
async function boughtSince(
  config: EmailConfig,
  email: string,
  one: Due,
  page: Page,
  fetchFn: typeof fetch
): Promise<boolean | Outcome> {
  let response: Response;
  try {
    response = await fetchFn(
      `${config.serverUrl}/api/v1/server/commerce/buyers/orders?${new URLSearchParams(
        {
          email,
          sellerType: 'workspace',
          sellerId: page.workspaceId,
          limit: '50',
        }
      )}`,
      {
        headers: {
          authorization: `Bearer ${config.token}`,
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
  } catch {
    return { as: 'retry' };
  }
  if (!response.ok)
    return { as: 'end', why: `buyer-orders-${response.status}` };
  type Order = { paidAt?: unknown; lines?: { itemId?: unknown }[] };
  const body = (await response.json().catch(() => null)) as {
    docs?: Order[];
    data?: { docs?: Order[] };
  } | null;
  const docs = body?.data?.docs ?? body?.docs;
  if (!Array.isArray(docs)) return { as: 'retry' };
  return docs.some(
    (order) =>
      text(order.paidAt) >= one.askedAt ||
      (order.lines ?? []).some((line) => line.itemId === one.itemId)
  );
}

/** Takes a reminder for this run; false when another run has it. */
async function claim(selling: D1Database, one: Due, id: string, at: string) {
  const { meta } = await selling
    .prepare(
      `INSERT INTO checkout_reminders (order_id, id, site_id, asked_at, tries, at)
       VALUES (?1, ?2, ?3, ?4, 1, ?5)
       ON CONFLICT (order_id) DO UPDATE SET tries = tries + 1, at = ?5
       WHERE status = 'waiting' AND tries = ?6`
    )
    .bind(one.orderId, id, one.siteId, one.askedAt, at, one.tries ?? -1)
    .run();
  return meta.changes > 0;
}
