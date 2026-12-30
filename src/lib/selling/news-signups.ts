/*
 * Newsletter sign-ups who may get a creator's news (#279, #29). Anyone can
 * type any address into a box on a page, so a sign-up counts only once that
 * address confirmed it: the sites Worker emails a link when the sign-up is
 * taken (sites/src/forms.ts), and its page in the app (/confirm-news/<code>)
 * asks once more. Only where creators can write to people at all: with
 * BUYER_EMAILS on, on a page that may sell and has a postal address, so
 * nobody is asked to confirm emails that could never come.
 *
 * The address stays in the answer (form_answers) and is read from it when an
 * email goes: once the creator deletes the answer, or it's older than the
 * page keeps answers, that person is off the list. `news_signups` holds only
 * its hash with the page's id. Relative imports only, for both Workers.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { readSellerContact } from '../seller-contact.ts';
import {
  askToSend,
  type EmailConfig,
  emailTaken,
} from '../transactional-email.ts';
import {
  confirmMessage,
  DAY_MS,
  emailKeyOf,
  isStopCode,
  newStopCode,
} from './buyer-emails.ts';
import { buyerEmailsOn } from './buyer-news.ts';
import { sellingDb } from './db.ts';
import { readKillSwitch, sellingBuilt } from './switches.ts';

/** Raised when what they agree to changes (BUYER_SELLING_WORDS.confirmNews). */
export const CONFIRM_WORDING_VERSION = '1';
/** How long a confirm link works. */
export const CONFIRM_WITHIN_MS = 7 * DAY_MS;

export const confirmPath = (code: string) => `/confirm-news/${code}`;

type Env = { DB: D1Database } & Readonly<Record<string, unknown>>;

/** Whether sign-ups on this page are asked to confirm, as published. */
export async function asksToConfirm(
  env: Env,
  siteId: string,
  legal: unknown
): Promise<boolean> {
  if (
    !buyerEmailsOn(env as { BUYER_EMAILS?: string }) ||
    !sellingBuilt(env) ||
    !readSellerContact(legal)?.address
  )
    return false;
  const site = await env.DB.prepare(
    'SELECT selling_allowed AS allowed FROM sites WHERE id = ?1'
  )
    .bind(siteId)
    .first<{ allowed: 0 | 1 }>();
  return site?.allowed === 1 && (await readKillSwitch(env.DB));
}

/** What became of asking: only `asked` sent an email. */
export type Asked = 'asked' | 'known' | 'day-limit' | 'failed';

/**
 * Emails one sign-up the link that confirms it. Nothing goes to an address
 * that confirmed already and hasn't stopped since, nor to one asked in the
 * last day, however often it's typed. Logs no address.
 */
export async function askToConfirm(
  env: Env,
  given: {
    siteId: string;
    answerId: string;
    email: string;
    /** The page's name, as its visitors know it. */
    seller: string;
    legal: unknown;
    handle: string;
    appUrl: string;
    config: EmailConfig;
    /** The most sent in a UTC day over every page (appPerDay). */
    perDay: number;
    now?: Date;
    fetchFn?: typeof fetch;
  }
): Promise<Asked> {
  const { siteId, now = new Date() } = given;
  const contact = readSellerContact(given.legal);
  if (!contact?.address) return 'failed';
  const at = now.toISOString();
  const key = await emailKeyOf(siteId, given.email);
  const before = await env.DB.prepare(
    `SELECT MAX(CASE WHEN confirmed_at IS NULL THEN asked_at END) AS asked
     FROM news_signups WHERE site_id = ?1 AND email_key = ?2`
  )
    .bind(siteId, key)
    .first<{ asked: string | null }>();
  if (await onTheList(env, siteId, given.email)) return 'known';
  if (
    before?.asked &&
    before.asked > new Date(now.getTime() - DAY_MS).toISOString()
  )
    return 'known';
  const today = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM news_signups WHERE asked_at >= ?1'
  )
    .bind(`${at.slice(0, 10)}T00:00:00.000Z`)
    .first<{ n: number }>();
  if ((today?.n ?? 0) >= given.perDay) return 'day-limit';

  const id = newStopCode();
  const seller = given.seller.trim().slice(0, 200) || given.handle;
  await env.DB.prepare(
    `INSERT INTO news_signups
     (id, site_id, answer_id, email_key, seller_name, wording_version, asked_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
  )
    .bind(id, siteId, given.answerId, key, seller, CONFIRM_WORDING_VERSION, at)
    .run();
  const answer = await askToSend(
    given.config,
    {
      to: given.email,
      ...confirmMessage({
        seller,
        contact: { email: contact.email, address: contact.address },
        appUrl: given.appUrl,
        handle: given.handle,
        confirmHref: `${given.appUrl.replace(/\/+$/, '')}${confirmPath(id)}`,
      }),
    },
    `confirm-news-${id}`,
    given.fetchFn
  );
  if (emailTaken(answer)) return 'asked';
  console.error('confirm-news-failed', answer.code ?? answer.status);
  // Unless it may have gone after all, signing up again asks again.
  if (answer.status > 0 && answer.status < 500)
    await env.DB.prepare('DELETE FROM news_signups WHERE id = ?1')
      .bind(id)
      .run();
  return 'failed';
}

/**
 * Whether this address confirmed a sign-up on the page and hasn't stopped its
 * emails since.
 */
export async function onTheList(
  env: { DB: D1Database },
  siteId: string,
  email: string
): Promise<boolean> {
  const key = await emailKeyOf(siteId, email);
  const row = await env.DB.prepare(
    `SELECT MAX(confirmed_at) AS confirmed FROM news_signups
     WHERE site_id = ?1 AND email_key = ?2`
  )
    .bind(siteId, key)
    .first<{ confirmed: string | null }>();
  if (!row?.confirmed) return false;
  const stopped = await stoppedAt(env, siteId, key);
  return !stopped || stopped < row.confirmed;
}

/** When this address last asked the page to stop, or null. */
export async function stoppedAt(
  env: { DB: D1Database },
  siteId: string,
  key: string
): Promise<string | null> {
  const row = await sellingDb(env)
    .prepare(
      `SELECT stopped_at AS at FROM buyer_email_stops
       WHERE site_id = ?1 AND email_key = ?2`
    )
    .bind(siteId, key)
    .first<{ at: string }>();
  return row?.at ?? null;
}

/** What a confirm link opens on: null for one we never sent. */
export async function confirmLink(
  env: Env,
  code: string,
  now = new Date()
): Promise<{ seller: string; state: 'ask' | 'done' | 'old' } | null> {
  if (!isStopCode(code)) return null;
  const row = await env.DB.prepare(
    `SELECT site_id AS siteId, email_key AS key, seller_name AS seller,
     asked_at AS asked, confirmed_at AS confirmed
     FROM news_signups WHERE id = ?1`
  )
    .bind(code)
    .first<{
      siteId: string;
      key: string;
      seller: string;
      asked: string;
      confirmed: string | null;
    }>();
  if (!row) return null;
  const { seller } = row;
  const stopped = await stoppedAt(env, row.siteId, row.key);
  // Their stop came after this sign-up: an old link never starts it again.
  if (stopped && stopped >= (row.confirmed ?? row.asked))
    return { seller, state: 'old' };
  if (row.confirmed) return { seller, state: 'done' };
  return { seller, state: row.asked > oldest(now) ? 'ask' : 'old' };
}

const oldest = (now: Date) =>
  new Date(now.getTime() - CONFIRM_WITHIN_MS).toISOString();

/** Confirms a sign-up, once; a link that's too old confirms nothing. */
export async function confirmSignup(
  env: Env,
  code: string,
  now = new Date()
): Promise<boolean> {
  if ((await confirmLink(env, code, now))?.state !== 'ask') return false;
  const { meta } = await env.DB.prepare(
    `UPDATE news_signups SET confirmed_at = ?2
     WHERE id = ?1 AND confirmed_at IS NULL`
  )
    .bind(code, now.toISOString())
    .run();
  return meta.changes > 0;
}

/**
 * Confirms a sign-up, now or before, and gives it, for what hears of a new
 * subscriber. Null when the link confirms nothing: it's too old, unknown, or
 * they stopped the page's emails since.
 */
export async function confirmedBy(
  env: Env,
  code: string,
  now = new Date()
): Promise<{ siteId: string; answerId: string } | null> {
  await confirmSignup(env, code, now);
  if ((await confirmLink(env, code, now))?.state !== 'done') return null;
  return env.DB.prepare(
    `SELECT site_id AS siteId, answer_id AS answerId FROM news_signups
     WHERE id = ?1`
  )
    .bind(code)
    .first<{ siteId: string; answerId: string }>();
}

/** A page's confirmed sign-ups, the latest first. */
export const confirmedSignups = async (db: D1Database, siteId: string) =>
  (
    await db
      .prepare(
        `SELECT id, email_key AS key, confirmed_at AS at FROM news_signups
         WHERE site_id = ?1 AND confirmed_at IS NOT NULL
         ORDER BY confirmed_at DESC LIMIT 5000`
      )
      .bind(siteId)
      .all<{ id: string; key: string; at: string }>()
  ).results;

/**
 * A confirmed sign-up's address, from its answer, and the seller as its
 * confirm email named them, so what follows comes from the name they said
 * yes to. Null once the answer is gone.
 */
export async function signupPerson(
  db: D1Database,
  siteId: string,
  id: string
): Promise<{ email: string; seller: string } | null> {
  const row = await db
    .prepare(
      `SELECT a.answers, n.seller_name AS seller FROM news_signups n
       JOIN form_answers a ON a.id = n.answer_id
       WHERE n.id = ?1 AND n.site_id = ?2 AND n.confirmed_at IS NOT NULL`
    )
    .bind(id, siteId)
    .first<{ answers: string; seller: string }>();
  if (!row) return null;
  const answers = JSON.parse(row.answers) as {
    type?: string;
    value?: unknown;
  }[];
  const email = answers.find((one) => one.type === 'email')?.value;
  return typeof email === 'string' && email
    ? { email, seller: row.seller }
    : null;
}

/** The seller's name a sign-up said yes to; null once it's gone. */
export const signupSeller = async (db: D1Database, id: string) =>
  (
    await db
      .prepare('SELECT seller_name AS seller FROM news_signups WHERE id = ?1')
      .bind(id)
      .first<{ seller: string }>()
  )?.seller ?? null;
