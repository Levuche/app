/*
 * Emails a creator writes to their buyers (#279): the limits, what may be
 * sent, who gets it, and the message as it arrives. Plain data and
 * functions, shared by the app (Selling > Emails), the sites Worker's
 * five-minute job (buyer-email-run.ts) and node's tests. The tables are in
 * buyer-email-store.ts.
 *
 * Only a buyer who ticked the buy page's box (a `seller-news` row in
 * buyer_consents, buyer-news.ts), or someone who signed up on the page and
 * confirmed it by email (news-signups.ts), who hasn't asked to stop since,
 * is ever sent one. Buildbase's own suppression is for the whole app, so stopping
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
  /** Their order, or for a sign-up its own id (news-signups.ts). */
  orderId: string;
  yesAt: string;
  /** Every product they bought and kept. */
  itemIds: string[];
  /** The address as the page keeps it (emailKeyOf), to count nobody twice. */
  key?: string;
  /** Signed up on the page, rather than when buying. */
  signup?: true;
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
    const key = await emailKeyOf(siteId, email);
    if (stoppedSince(stops, key, person.yesAt)) continue;
    kept.push({ ...person, itemIds: [...new Set(person.itemIds)], key });
  }
  return kept.sort((a, b) => b.yesAt.localeCompare(a.yesAt));
}

/** Whether this address asked to stop at or after its yes. */
const stoppedSince = (
  stops: ReadonlyMap<string, string>,
  key: string,
  yesAt: string
) => (stops.get(key) ?? '') >= yesAt;

/**
 * The confirmed sign-ups an email may go to: the latest of each address,
 * unless it asked to stop since.
 */
export function signupsToEmail(
  signups: readonly { id: string; key: string; at: string }[],
  stops: ReadonlyMap<string, string>
): NewsPerson[] {
  const latest = new Map<string, NewsPerson>();
  for (const { id, key, at } of signups)
    if (at > (latest.get(key)?.yesAt ?? '') && !stoppedSince(stops, key, at))
      latest.set(key, {
        orderId: id,
        yesAt: at,
        itemIds: [],
        key,
        signup: true,
      });
  return [...latest.values()].sort((a, b) => b.yesAt.localeCompare(a.yesAt));
}

/** The choice of only those who signed up; else a product's id, or all. */
export const SIGNUPS = 'signups';

/**
 * Who a choice in "Who gets it" means: everyone, once each (as a buyer when
 * they're both), those who signed up, or one product's buyers.
 */
export function chosenPeople(
  { buyers, signups }: { buyers: NewsPerson[]; signups: NewsPerson[] },
  choice: string
): NewsPerson[] {
  if (choice === SIGNUPS) return audienceOf(signups, null);
  if (choice) return audienceOf(buyers, choice);
  const bought = new Set(buyers.map((person) => person.key));
  return audienceOf(
    [...buyers, ...signups.filter(({ key }) => !bought.has(key))].sort((a, b) =>
      b.yesAt.localeCompare(a.yesAt)
    ),
    null
  );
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

/** What every email to a person about a page has, whoever wrote it. */
interface Letter {
  subject: string;
  body: string;
  /** Why it came. */
  why: string;
  /** The code of its stop link; none when there's nothing to stop. */
  code?: string;
  seller: string;
  /** The email and address the letter's foot names (#1554's who-sells isn't). */
  contact: Required<Pick<SellerContact, 'email' | 'address'>>;
  /** The app, for the stop and report links. */
  appUrl: string;
  handle: string;
}

type LetterEmail = Required<
  Pick<TextEmail, 'subject' | 'text' | 'html' | 'fromName' | 'replyTo'>
>;

/**
 * An email as it arrives: its words, then why it came, the link that stops
 * them, who sent it with their address, and how to report it. It comes from
 * Levuche's own sending address under the seller's name, and a reply goes
 * straight to the seller's contact email.
 */
export function sellerLetter(given: Letter): LetterEmail {
  const words = BUYER_SELLING_WORDS.newsEmail;
  const app = given.appUrl.replace(/\/+$/, '');
  const seller = noTags(given.seller);
  const address = noTags(given.contact.address);
  const stop = given.code ? `${app}${stopPath(given.code)}` : null;
  const report = `${app}/report/${encodeURIComponent(given.handle)}`;
  const write = words.write(seller, given.contact.email);
  const body = noTags(given.body);
  const why = noTags(given.why);
  const text = [
    body,
    '-- ',
    stop ? `${why}\n${words.stop}: ${stop}` : why,
    `${seller}\n${address}\n${write}`,
    `${words.sentWith} ${words.report}: ${report}`,
  ].join('\n\n');
  const small = (inner: string) => `<p style="margin:0 0 12px">${inner}</p>`;
  const link = (href: string, label: string) =>
    `<a href="${escaped(href)}" style="color:#475069">${escaped(label)}</a>`;
  const html = `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;font-size:16px;line-height:1.5;color:#10182c;max-width:600px">${paragraphs(
    body
  )}<div style="border-top:1px solid #d5dae5;margin-top:24px;padding-top:16px;font-size:13px;color:#475069">${small(
    `${escaped(why)}${stop ? ` ${link(stop, words.stop)}` : ''}`
  )}${small(
    `${escaped(seller)}<br>${address.split('\n').map(escaped).join('<br>')}<br>${escaped(write)}`
  )}${small(
    `${escaped(words.sentWith)} ${link(report, words.report)}`
  )}</div></div>`;
  return {
    subject: noTags(given.subject),
    text,
    html,
    fromName: senderName(given.seller),
    replyTo: given.contact.email,
  };
}

type From = Pick<Letter, 'seller' | 'contact' | 'appUrl' | 'handle'>;

/** The email a creator wrote, as one person gets it. */
export const buyerEmailMessage = (
  given: From & {
    email: BuyerEmailDraft;
    code: string;
    /** They signed up on the page, rather than when buying. */
    signup?: boolean;
  }
): LetterEmail =>
  sellerLetter({
    ...given,
    // Not all of it: the saved email has a seller's name of its own.
    subject: given.email.subject,
    body: given.email.body,
    why: BUYER_SELLING_WORDS.newsEmail[given.signup ? 'whySignup' : 'why'](
      given.seller
    ),
  });

/** The one reminder of an unpaid checkout, with the way back to buy it. */
export function reminderMessage(
  given: From & { title: string; buyHref: string; code: string }
): LetterEmail {
  const words = BUYER_SELLING_WORDS.reminderEmail;
  const title =
    given.title.replace(/\s+/g, ' ').trim().slice(0, 80) || words.product;
  return sellerLetter({
    ...given,
    subject: words.subject(title),
    body: [
      words.intro(title, given.seller),
      `${words.finish}\n${given.buyHref}`,
      words.once,
    ].join('\n\n'),
    why: words.why(given.seller),
  });
}

/** The email that asks a newsletter sign-up to confirm. */
export function confirmMessage(
  given: From & { confirmHref: string }
): LetterEmail {
  const words = BUYER_SELLING_WORDS.confirmNews;
  return sellerLetter({
    ...given,
    subject: words.subject(given.seller.replace(/\s+/g, ' ').slice(0, 80)),
    body: [
      `${words.intro(given.seller)}\n${given.confirmHref}`,
      words.otherwise,
    ].join('\n\n'),
    why: words.why(given.seller),
  });
}
