/*
 * Emails a creator writes to their buyers (#279): the limits, what may be
 * sent, who gets it, and the message as it arrives. Plain data and
 * functions, shared by the app (Selling > Emails), the sites Worker's
 * five-minute job (buyer-email-run.ts) and node's tests. The tables are in
 * buyer-email-store.ts.
 *
 * Only a buyer who ticked the buy page's box (a `seller-news` row in
 * buyer_consents, buyer-news.ts) and hasn't asked to stop since is ever
 * sent one. Buildbase's own suppression is for the whole app, so stopping
 * one page's emails is kept here, per page.
 *
 * A buyer's address is never kept or logged: it's read from the order when
 * the email goes, and a stop is kept under a hash of the page and address.
 */
import type { SellerContact } from '../seller-contact.ts';
import { senderName } from './mail-from.ts';
import { BUYER_SELLING_WORDS } from '../selling-copy.ts';
import type { TextEmail } from '../transactional-email.ts';
import type { SaleDetail } from './sales.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const SUBJECT_MAX = 120;
export const BODY_MAX = 5000;
/** The most people one email goes to: the latest to say yes, when more did. */
export const PEOPLE_MAX = 500;
/** How often one page may write: once a day, and four times in 30 days. */
export const EMAILS_PER_DAY = 1;
export const EMAILS_PER_MONTH = 4;
export const DAY_MS = DAY;
export const MONTH_MS = 30 * DAY;
/** How long after Send the first copy goes, so a mistake can be undone. */
export const UNDO_MS = 5 * 60_000;
/** An email still not all sent this long after Send stops there. */
export const TOO_OLD_MS = 3 * DAY;
/** Copies sent in one run of the five-minute job. */
export const RUN_MAX = 50;
/** Copies sent in a UTC day over every page, unless the deploy says. */
export const APP_PER_DAY = 1000;
export const TRIES_MAX = 3;
/**
 * Buildbase holds an idempotency key for 24 hours: a copy whose last try
 * may have gone isn't tried again near or past that, so nobody gets two.
 */
export const RETRY_WITHIN_MS = 20 * HOUR;

/** The deploy's limit over every page, BUYER_EMAILS_PER_DAY. */
export function appPerDay(value: string | undefined): number {
  const asked = value?.trim() ? Number(value) : Number.NaN;
  return Number.isInteger(asked) && asked >= 0 ? asked : APP_PER_DAY;
}

/** An email as its creator typed it, checked. */
export interface BuyerEmailDraft {
  subject: string;
  body: string;
}

export type BuyerEmailProblem =
  'empty' | 'too-long' | 'one-line' | 'double-braces';

export type BuyerEmailErrors = Partial<
  Record<keyof BuyerEmailDraft, BuyerEmailProblem>
>;

/**
 * Checks the subject and message. Double braces are refused: Buildbase
 * reads them as merge tags, so they'd arrive empty or as something else.
 */
export function checkBuyerEmail(typed: {
  subject: unknown;
  body: unknown;
}):
  | { email: BuyerEmailDraft; errors?: undefined }
  | { email?: undefined; errors: BuyerEmailErrors } {
  const clean = (value: unknown) =>
    typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
  const subject = clean(typed.subject);
  const body = clean(typed.body);
  const problem = (text: string, max: number): BuyerEmailProblem | null =>
    !text
      ? 'empty'
      : text.length > max
        ? 'too-long'
        : /\{\{|\}\}/.test(text)
          ? 'double-braces'
          : null;
  const errors: BuyerEmailErrors = {};
  const inSubject =
    problem(subject, SUBJECT_MAX) ??
    (/[\u0000-\u001f\u007f\u2028\u2029]/.test(subject) ? 'one-line' : null);
  const inBody = problem(body, BODY_MAX);
  if (inSubject) errors.subject = inSubject;
  if (inBody) errors.body = inBody;
  return inSubject || inBody ? { errors } : { email: { subject, body } };
}

/** One page's one-way name for an address: 64 hex characters. */
export async function emailKeyOf(siteId: string, email: string) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${siteId}:${email.trim().toLowerCase()}`)
  );
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

/** A buyer's yes: the order it came with, and when. */
export interface NewsYes {
  orderId: string;
  at: string;
}

/** Someone an email may go to: their order, never their address. */
export interface NewsPerson {
  orderId: string;
  yesAt: string;
  /** Every product they bought and kept. */
  itemIds: string[];
}

/**
 * Who said yes and hasn't stopped since, newest yes first, once each
 * however often they bought. Only orders that stand: paid, or refunded in
 * part. `stops` is when each address (by emailKeyOf) asked to stop.
 */
export async function buyersToEmail(
  siteId: string,
  orders: readonly Pick<SaleDetail, 'id' | 'standing' | 'buyer' | 'items'>[],
  yeses: readonly NewsYes[],
  stops: ReadonlyMap<string, string>
): Promise<NewsPerson[]> {
  const yesOf = new Map(yeses.map((yes) => [yes.orderId, yes.at]));
  const people = new Map<string, NewsPerson>();
  for (const order of orders) {
    const email = order.buyer.email?.trim().toLowerCase();
    if (!email) continue;
    if (order.standing !== 'paid' && order.standing !== 'partly-refunded')
      continue;
    const person = people.get(email) ?? { orderId: '', yesAt: '', itemIds: [] };
    person.itemIds.push(...order.items.map((item) => item.id));
    const yesAt = yesOf.get(order.id);
    if (yesAt && yesAt > person.yesAt) {
      person.orderId = order.id;
      person.yesAt = yesAt;
    }
    people.set(email, person);
  }
  const kept: NewsPerson[] = [];
  for (const [email, person] of people) {
    if (!person.yesAt) continue;
    const stoppedAt = stops.get(await emailKeyOf(siteId, email));
    if (stoppedAt && stoppedAt >= person.yesAt) continue;
    kept.push({ ...person, itemIds: [...new Set(person.itemIds)] });
  }
  return kept.sort((a, b) => b.yesAt.localeCompare(a.yesAt));
}

/** Those an email goes to: every product's buyers, or one's; at most PEOPLE_MAX. */
export const audienceOf = (
  people: readonly NewsPerson[],
  itemId: string | null
) =>
  people
    .filter((person) => !itemId || person.itemIds.includes(itemId))
    .slice(0, PEOPLE_MAX);

/** A copy's stop link opens this path in the app. */
export const stopPath = (code: string) => `/stop-emails/${code}`;
/** Where the mailbox's own unsubscribe button posts, for the same copy. */
export const oneClickPath = (code: string) => `${stopPath(code)}/now`;

/**
 * Answers that post: only the one a mailbox sends (RFC 8058,
 * `List-Unsubscribe=One-Click`) stops anything, so nothing that merely
 * follows addresses can.
 */
export async function oneClickStop(
  request: Request,
  stop: () => Promise<boolean>
): Promise<Response> {
  const answer = (status: number) =>
    new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  const form = await request.formData().catch(() => null);
  if (form?.get('List-Unsubscribe') !== 'One-Click') return answer(400);
  return answer((await stop()) ? 200 : 404);
}

/** The stop link of a creator's test: it says so and stops nothing. */
export const TEST_CODE = 'test';
export const isStopCode = (value: string) => /^[a-f0-9]{32}$/.test(value);

/** A new recipient's id: 32 random hex characters nobody can guess. */
export const newStopCode = () => crypto.randomUUID().replaceAll('-', '');

const escaped = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/** Text as HTML: escaped, with web addresses as links. */
function linked(text: string) {
  return text
    .split(/(https?:\/\/[^\s<>"']+)/)
    .map((part, index) => {
      if (index % 2 === 0) return escaped(part);
      // A full stop or bracket after an address isn't part of it.
      const end = /[.,;:!?)\]}]+$/.exec(part)?.[0] ?? '';
      const href = escaped(part.slice(0, part.length - end.length));
      return `<a href="${href}" style="color:#1a4fd6">${href}</a>${escaped(end)}`;
    })
    .join('');
}

const paragraphs = (text: string) =>
  text
    .split(/\n{2,}/)
    .map(
      (part) =>
        `<p style="margin:0 0 16px">${part.split('\n').map(linked).join('<br>')}</p>`
    )
    .join('');

/** No merge tag from a name or an address either: braces come apart. */
const noTags = (text: string) =>
  text.replace(/\{(?=\{)/g, '{ ').replace(/\}(?=\})/g, '} ');

/**
 * The email as a buyer gets it: the creator's words, then why it came, the
 * link that stops them, who sent it with their address, and how to report
 * it. It comes from Levuche's own sending address under the seller's name,
 * and a reply goes straight to the seller's contact email.
 */
export function buyerEmailMessage(given: {
  email: BuyerEmailDraft;
  seller: string;
  contact: Required<SellerContact>;
  /** The app, for the stop and report links. */
  appUrl: string;
  handle: string;
  code: string;
}): Required<
  Pick<TextEmail, 'subject' | 'text' | 'html' | 'fromName' | 'replyTo'>
> {
  const words = BUYER_SELLING_WORDS.newsEmail;
  const app = given.appUrl.replace(/\/+$/, '');
  const seller = noTags(given.seller);
  const address = noTags(given.contact.address);
  const stop = `${app}${stopPath(given.code)}`;
  const report = `${app}/report/${encodeURIComponent(given.handle)}`;
  const write = words.write(seller, given.contact.email);
  const body = noTags(given.email.body);
  const text = [
    body,
    '-- ',
    `${words.why(seller)}\n${words.stop}: ${stop}`,
    `${seller}\n${address}\n${write}`,
    `${words.sentWith} ${words.report}: ${report}`,
  ].join('\n\n');
  const small = (inner: string) => `<p style="margin:0 0 12px">${inner}</p>`;
  const link = (href: string, label: string) =>
    `<a href="${escaped(href)}" style="color:#475069">${escaped(label)}</a>`;
  const html = `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;font-size:16px;line-height:1.5;color:#10182c;max-width:600px">${paragraphs(
    body
  )}<div style="border-top:1px solid #d5dae5;margin-top:24px;padding-top:16px;font-size:13px;color:#475069">${small(
    `${escaped(words.why(seller))} ${link(stop, words.stop)}`
  )}${small(
    `${escaped(seller)}<br>${address.split('\n').map(escaped).join('<br>')}<br>${escaped(write)}`
  )}${small(
    `${escaped(words.sentWith)} ${link(report, words.report)}`
  )}</div></div>`;
  return {
    subject: noTags(given.email.subject),
    text,
    html,
    fromName: senderName(given.seller),
    replyTo: given.contact.email,
  };
}
