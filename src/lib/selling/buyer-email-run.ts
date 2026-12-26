/*
 * Sending the emails creators wrote to their buyers (#279): the sites
 * Worker's five-minute job (sites/src/worker.ts). Each run sends up to
 * RUN_MAX copies, one after another, so buying's own calls to Buildbase
 * always have room under the key's limit. Relative imports only, for the
 * Worker and node's tests.
 *
 * Nothing goes unless BUYER_EMAILS and SELLING are on, the team's kill
 * switch is on, and the page is live, may sell and has a contact email and
 * a postal address. For each copy the order is read again from Buildbase,
 * so a refunded buyer or one who has stopped since gets nothing; a sign-up's
 * address is read from its answer, so a deleted one gets nothing either. Never
 * throws; logs counts and Buildbase's status, never an address or a word
 * of the email.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { readSellerContact } from '../seller-contact.ts';
import {
  askToSend,
  type EmailConfig,
  emailTaken,
} from '../transactional-email.ts';
import {
  buyerEmailMessage,
  emailKeyOf,
  oneClickPath,
  RETRY_WITHIN_MS,
  RUN_MAX,
  TOO_OLD_MS,
  TRIES_MAX,
} from './buyer-emails.ts';
import { sellingDb, type SellingEnv } from './db.ts';
import { signupPerson } from './news-signups.ts';
import { readSale } from './sales.ts';
import { readKillSwitch } from './switches.ts';

export interface BuyerEmailRun {
  /** BUYER_EMAILS and SELLING are both on for this deploy. */
  on: boolean;
  /** The org API key and server; null when emails are off. */
  config: EmailConfig | null;
  appUrl: string;
  /** Copies in a UTC day over every page (appPerDay). */
  perDay: number;
  /** Buildbase here takes an unsubscribe address (mailFromSellerOn). */
  oneClick?: boolean;
  now?: Date;
  fetchFn?: typeof fetch;
}

export interface BuyerEmailResult {
  sent: number;
  skipped: number;
  failed: number;
  /** Why the run did nothing, or ended early. */
  ended?: string;
}

interface Due {
  id: string;
  siteId: string;
  workspaceId: string;
  handle: string;
  legal: string;
  seller: string;
  subject: string;
  body: string;
}

interface Copy {
  id: string;
  /** What orderId is: Buildbase's order, or a sign-up (news-signups.ts). */
  person: 'order' | 'signup';
  orderId: string;
  yesAt: string;
  tries: number;
  at: string | null;
}

const ORDER_TIMEOUT_MS = 10_000;

/** What became of one copy. `end` stops the run: nothing else would go. */
export type Outcome =
  | { as: 'sent' | 'skipped' | 'failed' }
  | { as: 'retry' }
  | { as: 'end'; why: string };

/** One order as Buildbase has it now, if it's this page's. */
export async function readOrder(
  config: EmailConfig,
  orderId: string,
  workspaceId: string,
  fetchFn: typeof fetch
): Promise<{ order: Record<string, unknown> } | Outcome> {
  let response: Response;
  try {
    response = await fetchFn(
      `${config.serverUrl}/api/v1/server/commerce/orders/${encodeURIComponent(orderId)}`,
      {
        headers: {
          authorization: `Bearer ${config.token}`,
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(ORDER_TIMEOUT_MS),
      }
    );
  } catch {
    return { as: 'retry' };
  }
  if (response.status === 404) return { as: 'skipped' };
  // The key's role can't read orders, or Buildbase is busy: the same for
  // every copy, so nothing is used up.
  if (!response.ok) return { as: 'end', why: `orders-${response.status}` };
  type Order = { seller?: { subject?: { type?: unknown; id?: unknown } } };
  const body = (await response.json().catch(() => null)) as
    (Order & { order?: Order }) | null;
  const order = body?.order ?? body;
  const subject = order?.seller?.subject;
  if (!order || subject?.type !== 'workspace' || subject.id !== workspaceId)
    return { as: 'skipped' };
  return { order: { ...order } };
}

/** The buyer's address, if the order still stands and is this page's. */
async function buyerOf(
  config: EmailConfig,
  orderId: string,
  workspaceId: string,
  fetchFn: typeof fetch
): Promise<{ email: string } | Outcome> {
  const read = await readOrder(config, orderId, workspaceId, fetchFn);
  if ('as' in read) return read;
  const sale = readSale(read.order);
  if (sale?.standing !== 'paid' && sale?.standing !== 'partly-refunded')
    return { as: 'skipped' };
  return sale.buyer.email
    ? { email: sale.buyer.email }
    : { as: 'skipped' as const };
}

/** Emails sent to people about pages so far in this UTC day. */
export async function sentToday(selling: D1Database, at: string) {
  const row = await selling
    .prepare(
      `SELECT (SELECT COUNT(*) FROM buyer_email_recipients
         WHERE status = 'sent' AND at >= ?1)
       + (SELECT COUNT(*) FROM checkout_reminders
         WHERE status = 'sent' AND at >= ?1) AS n`
    )
    .bind(`${at.slice(0, 10)}T00:00:00.000Z`)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** What Buildbase's answer to a send means for the copy. */
export function outcomeOf(answer: {
  status: number;
  code: string | null;
}): Outcome {
  const { status, code } = answer;
  if (emailTaken(answer)) return { as: 'sent' };
  // The key was used before: that copy went, with a footer since changed.
  if (code === 'IDEMPOTENCY_KEY_REUSED') return { as: 'sent' };
  if (code === 'IDEMPOTENCY_IN_PROGRESS') return { as: 'retry' };
  if (code === 'RECIPIENT_SUPPRESSED') return { as: 'skipped' };
  // Not allowed, suspended, no sender, or a limit: the same for everyone.
  if ([401, 403, 409, 429].includes(status))
    return { as: 'end', why: `send-${code ?? status}` };
  if (status === 0 || status >= 500) return { as: 'retry' };
  return { as: 'failed' };
}

export async function runBuyerEmails(
  env: SellingEnv,
  settings: BuyerEmailRun
): Promise<BuyerEmailResult> {
  const result: BuyerEmailResult = { sent: 0, skipped: 0, failed: 0 };
  try {
    return await run(env, settings, result);
  } catch (error) {
    console.error(
      'buyer-emails-failed',
      error instanceof Error ? error.name : 'unknown'
    );
    return { ...result, ended: 'unexpected' };
  }
}

async function run(
  env: SellingEnv,
  {
    on,
    config,
    appUrl,
    perDay,
    oneClick = false,
    now = new Date(),
    fetchFn = fetch,
  }: BuyerEmailRun,
  result: BuyerEmailResult
): Promise<BuyerEmailResult> {
  if (!on) return { ...result, ended: 'off' };
  const selling = sellingDb(env);
  const at = now.toISOString();
  await endOld(selling, now);
  if (!config) return { ...result, ended: 'no-key' };
  if (!(await readKillSwitch(env.DB)))
    return { ...result, ended: 'kill-switch' };

  const due = await dueEmails(env, at);
  if (!due.length) return result;

  const today = await sentToday(selling, at);
  let room = Math.min(RUN_MAX, perDay - today);
  if (room <= 0) return { ...result, ended: 'day-limit' };

  for (const email of due) {
    if (room <= 0) break;
    const contact = readSellerContact(parsedLegal(email.legal));
    if (!contact?.address) continue;
    const { address } = contact;
    // In no order, so one copy that always ends a run can't hold up the rest.
    const { results: copies } = await selling
      .prepare(
        `SELECT id, person, order_id AS orderId, yes_at AS yesAt, tries, at
         FROM buyer_email_recipients
         WHERE email_id = ?1 AND status = 'waiting'
         ORDER BY tries, random() LIMIT ?2`
      )
      .bind(email.id, room)
      .all<Copy>();
    for (const copy of copies) {
      room -= 1;
      if (!(await claim(selling, email.id, copy, at))) continue;
      const outcome = await sendCopy(copy, {
        ...email,
        contact: { email: contact.email, address },
      });
      if (outcome.as === 'end') {
        // Nothing was sent, so the copy keeps its tries.
        await selling
          .prepare(
            `UPDATE buyer_email_recipients SET tries = ?2, at = ?3
             WHERE id = ?1 AND status = 'waiting'`
          )
          .bind(copy.id, copy.tries, copy.at)
          .run();
        console.error('buyer-emails-ended', outcome.why);
        return { ...result, ended: outcome.why };
      }
      const status =
        outcome.as !== 'retry'
          ? outcome.as
          : copy.tries + 1 >= TRIES_MAX
            ? 'failed'
            : null;
      if (!status) continue;
      result[status] += 1;
      await selling
        .prepare('UPDATE buyer_email_recipients SET status = ?2 WHERE id = ?1')
        .bind(copy.id, status)
        .run();
    }
    await selling
      .prepare(
        `UPDATE buyer_emails SET status = 'sent', finished_at = ?2
         WHERE id = ?1 AND status = 'sending' AND NOT EXISTS (
           SELECT 1 FROM buyer_email_recipients
           WHERE email_id = ?1 AND status = 'waiting')`
      )
      .bind(email.id, at)
      .run();
  }
  return result;

  async function sendCopy(
    copy: Copy,
    email: Due & { contact: { email: string; address: string } }
  ): Promise<Outcome> {
    // Its last try may have gone, and Buildbase will soon forget it.
    if (
      copy.at &&
      now.getTime() - Date.parse(copy.at) > RETRY_WITHIN_MS &&
      copy.tries > 0
    )
      return { as: 'failed' };
    const mail = config as EmailConfig;
    const signup = copy.person === 'signup';
    const buyer: { email: string; seller?: string } | Outcome = signup
      ? await signupOf(env.DB, email.siteId, copy.orderId)
      : await buyerOf(mail, copy.orderId, email.workspaceId, fetchFn);
    if (!('email' in buyer)) return buyer;
    const key = await emailKeyOf(email.siteId, buyer.email);
    const stopped = await selling
      .prepare(
        `SELECT 1 AS yes FROM buyer_email_stops
         WHERE site_id = ?1 AND email_key = ?2 AND stopped_at >= ?3`
      )
      .bind(email.siteId, key, copy.yesAt)
      .first();
    if (stopped) return { as: 'skipped' };
    // Before the send: the stop link must work the moment it arrives.
    await selling
      .prepare('UPDATE buyer_email_recipients SET email_key = ?2 WHERE id = ?1')
      .bind(copy.id, key)
      .run();
    const message = buyerEmailMessage({
      email,
      // The page's name and the payment account's can differ: a sign-up only
      // ever saw the first.
      seller: buyer.seller ?? email.seller,
      contact: email.contact,
      appUrl,
      handle: email.handle,
      code: copy.id,
      signup,
    });
    return outcomeOf(
      await askToSend(
        mail,
        {
          to: buyer.email,
          ...message,
          ...(oneClick
            ? {
                unsubscribeUrl: `${appUrl.replace(/\/+$/, '')}${oneClickPath(copy.id)}`,
              }
            : {}),
        },
        `buyer-email-${copy.id}`,
        fetchFn
      )
    );
  }
}

/** A sign-up's address and seller's name, unless its answer is gone. */
async function signupOf(
  db: D1Database,
  siteId: string,
  id: string
): Promise<{ email: string; seller: string } | Outcome> {
  return (await signupPerson(db, siteId, id)) ?? { as: 'skipped' };
}

/**
 * The oldest 20 emails that are due, of pages that may send now. The pages
 * are asked apart from the emails (docs/DATABASE.md, "Two groups of
 * tables"), and before the 20 are taken, so emails of a page that may not
 * send never stand before another page's.
 */
async function dueEmails(env: SellingEnv, at: string): Promise<Due[]> {
  const selling = sellingDb(env);
  const DUE = `status IN ('queued', 'sending') AND send_after <= ?1`;
  const { results: waiting } = await selling
    .prepare(`SELECT DISTINCT site_id AS siteId FROM buyer_emails WHERE ${DUE}`)
    .bind(at)
    .all<{ siteId: string }>();
  if (!waiting.length) return [];
  const { results: pages } = await env.DB.prepare(
    `SELECT s.id AS siteId, s.workspace_id AS workspaceId, h.handle, s.legal
     FROM sites s JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
     WHERE s.id IN (SELECT value FROM json_each(?1))
     AND s.status = 'live' AND s.selling_allowed = 1
     AND json_extract(s.legal, '$.contact.address') IS NOT NULL`
  )
    .bind(JSON.stringify(waiting.map((one) => one.siteId)))
    .all<Pick<Due, 'siteId' | 'workspaceId' | 'handle' | 'legal'>>();
  if (!pages.length) return [];
  const { results: emails } = await selling
    .prepare(
      `SELECT id, site_id AS siteId, seller_name AS seller, subject, body
       FROM buyer_emails WHERE ${DUE}
       AND site_id IN (SELECT value FROM json_each(?2))
       ORDER BY send_after LIMIT 20`
    )
    .bind(at, JSON.stringify(pages.map((one) => one.siteId)))
    .all<Pick<Due, 'id' | 'siteId' | 'seller' | 'subject' | 'body'>>();
  const pageOf = new Map(pages.map((page) => [page.siteId, page]));
  return emails.map((email) => ({ ...pageOf.get(email.siteId)!, ...email }));
}

/**
 * Takes a copy for this run: false when another run has it, or its email
 * was stopped a moment ago. The email counts as sending from its first.
 */
async function claim(
  selling: D1Database,
  emailId: string,
  copy: Copy,
  at: string
) {
  const [taken] = await selling.batch([
    selling
      .prepare(
        `UPDATE buyer_email_recipients SET tries = tries + 1, at = ?3
         WHERE id = ?1 AND status = 'waiting' AND tries = ?2 AND EXISTS (
           SELECT 1 FROM buyer_emails WHERE id = ?4
           AND status IN ('queued', 'sending'))`
      )
      .bind(copy.id, copy.tries, at, emailId),
    selling
      .prepare(
        `UPDATE buyer_emails SET status = 'sending'
         WHERE id = ?1 AND status = 'queued'`
      )
      .bind(emailId),
  ]);
  return taken.meta.changes > 0;
}

/** Ends emails too old to be news any more, whatever held them up. */
async function endOld(selling: D1Database, now: Date) {
  const before = new Date(now.getTime() - TOO_OLD_MS).toISOString();
  await selling.batch([
    selling
      .prepare(
        `UPDATE buyer_email_recipients SET status = 'skipped'
         WHERE status = 'waiting' AND email_id IN (SELECT id FROM buyer_emails
           WHERE status IN ('queued', 'sending') AND created_at < ?1)`
      )
      .bind(before),
    selling
      .prepare(
        `UPDATE buyer_emails SET status = 'stopped', finished_at = ?2
         WHERE status IN ('queued', 'sending') AND created_at < ?1`
      )
      .bind(before, now.toISOString()),
  ]);
}

export function parsedLegal(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}
