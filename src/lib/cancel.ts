// Taking back something bought from Levuche within 14 days of paying: the
// page, several pages, an own-domain year or hiding the badge, and a section
// pack bought while they were sold. The law in the EU asks for a button on the site itself, labelled
// "withdraw from contract here", then a second press that confirms, then an
// email with the date and time; Levuche's Refund policy gives the same 14
// days to everyone. Here: which purchases a page holds, when each was paid,
// how long it can be cancelled, and the words. The record is in
// ./cancel-store.ts and the emails in ./cancel-email.ts.
//
// Plain functions with no Buildbase client, so the screens, the action and
// the tests share them.
import type { IAddOnOffer } from '@buildbase/sdk';
import { NO_BADGE_FEATURE, PAGES_FEATURE, SITE_FEATURE } from './billing.ts';
import { dayWords, DOMAIN_FEATURE } from './domains.ts';
import { isAddOnFeature, PACK_NAMES, packOfFeature } from './packs.ts';

/** How long after paying something can be cancelled. */
export const CANCEL_DAYS = 14;
/** How soon the money goes back, as the Refund policy says. */
export const REFUND_WORKDAYS = 5;
export const REFUND_POLICY_URL = 'https://levuche.com/refunds';

const DAY = 86_400_000;

/** Something the page holds that was paid for once. */
export interface Purchase {
  /** The purchase's first grant in Buildbase, by id. */
  grantId: string;
  offerSlug: string;
  /** What it switches on: `site`, `pages`, `pack-…`, `domain`, `no-badge`. */
  feature: string;
  /** What it's called, for the person who bought it. */
  name: string;
  /** What stops once it's paid back. */
  after: string;
  /** When it was paid, or null when Buildbase doesn't say. */
  paidAt: string | null;
}

type Offer = Pick<IAddOnOffer, 'slug' | 'name' | 'items' | 'held'>;

/**
 * When a grant was written, from its id: Buildbase's ids start with the
 * second they were made in, and a purchase's grants are written when Stripe
 * says it's paid. Read before `startsAt`, which is later than the payment
 * for a year bought early (it starts when the running one ends). It can
 * never be earlier than the payment, so nobody's 14 days are cut short.
 * Null for an id of another shape.
 */
export function writtenAt(id: string): number | null {
  return /^[0-9a-f]{24}$/i.test(id)
    ? Number.parseInt(id.slice(0, 8), 16) * 1000
    : null;
}

function paidAtOf(
  row: { id: string; startsAt?: string | null },
  now: Date
): string | null {
  // A clock a few minutes apart is still now.
  const soon = now.getTime() + 5 * 60_000;
  const starts = row.startsAt ? Date.parse(row.startsAt) : Number.NaN;
  for (const at of [writtenAt(row.id), starts])
    if (at !== null && Number.isFinite(at) && at > 0 && at <= soon)
      return new Date(at).toISOString();
  return null;
}

/** The feature a purchase is about: the page first, as billing events say. */
function featureOf(offer: Offer): string | null {
  const sold = offer.items
    .filter((one) => one.itemKind === 'feature' && isAddOnFeature(one.itemSlug))
    .map((one) => one.itemSlug);
  return sold.includes(SITE_FEATURE) ? SITE_FEATURE : (sold[0] ?? null);
}

/** What a purchase is called on the screens and in the emails. */
export function purchaseName(feature: string, several = false) {
  if (feature === SITE_FEATURE)
    return several ? 'Your page, with several pages' : 'Your page';
  if (feature === PAGES_FEATURE) return 'Several pages';
  if (feature === DOMAIN_FEATURE) return 'Your own domain for a year';
  if (feature === NO_BADGE_FEATURE) return 'Hiding the badge for a year';
  const pack = packOfFeature(feature);
  return pack ? PACK_NAMES[pack] : 'An extra';
}

/** What stops once it's paid back (what ./billing-events.ts then does). */
export function afterRefund(feature: string, anotherYear = false) {
  if (feature === SITE_FEATURE)
    return 'Your page goes offline. Your draft, its versions and your link are kept.';
  if (feature === PAGES_FEATURE)
    return 'Your live pages stay as they are until you next publish. To publish several pages after that, you buy them again.';
  if (anotherYear) return 'The other year you paid for stays.';
  if (feature === DOMAIN_FEATURE)
    return 'Your domain then sends visitors to your levuche.page address.';
  if (feature === NO_BADGE_FEATURE)
    return 'The badge and “Made with Levuche” show on your page again.';
  // A section pack, bought while they were sold: its sections are free now.
  return 'Your live page stays as it is, and its sections stay free.';
}

/**
 * Everything the page holds that was bought from Levuche, the last paid
 * first, from Buildbase's offers and what each says the page holds. A
 * payment still going through isn't one yet. One purchase can hold several
 * grants (a page with several pages), which share its purchase id.
 */
export function purchasesHeld(
  offers: readonly Offer[],
  now = new Date()
): Purchase[] {
  const found: Purchase[] = [];
  for (const offer of offers) {
    const feature = featureOf(offer);
    if (!feature) continue;
    const groups = new Map<string, Offer['held']>();
    for (const row of offer.held ?? []) {
      if (row.status !== 'active') continue;
      const key = row.purchaseId ?? row.id;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    for (const rows of groups.values()) {
      // The same grant whatever order Buildbase lists them in.
      const row = rows.reduce((a, b) => (b.id < a.id ? b : a));
      found.push({
        grantId: row.id,
        offerSlug: offer.slug,
        feature,
        name: purchaseName(
          feature,
          offer.items.some((one) => one.itemSlug === PAGES_FEATURE)
        ),
        after: afterRefund(feature, groups.size > 1),
        paidAt: paidAtOf(row, now),
      });
    }
  }
  return found.sort((a, b) => (b.paidAt ?? '~').localeCompare(a.paidAt ?? '~'));
}

/**
 * The last day it can be cancelled, in words. The day of paying doesn't
 * count, so it's the 14th day after it.
 */
export const lastDay = (paidAt: string) =>
  dayWords(new Date(Date.parse(paidAt) + CANCEL_DAYS * DAY).toISOString());

/**
 * Whether it can still be cancelled: until its last day has ended
 * everywhere, twelve hours after it ends in London's winter time. With no
 * day of paying it can, and the Levuche team checks: a button that isn't
 * there would take the 14 days away.
 */
export function canCancel(paidAt: string | null, now = new Date()) {
  if (paidAt === null) return true;
  const day = Math.floor(Date.parse(paidAt) / DAY) * DAY;
  return now.getTime() < day + (CANCEL_DAYS + 1) * DAY + DAY / 2;
}

/** The day the money should be back by: working days, from the day asked. */
export function payBackBy(askedAt: string) {
  const day = new Date(askedAt);
  for (let left = REFUND_WORKDAYS; left > 0;) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCDay() % 6 !== 0) left--;
  }
  return day.toISOString();
}

/** Said beside every Buy button, before anyone pays. */
export const CANCEL_LINE = `You can cancel within ${CANCEL_DAYS} days of paying and get all your money back, in Settings under Payment.`;

/** The words of Settings > Payment's Changed your mind? part. */
export const CANCEL_WORDS = {
  title: 'Changed your mind?',
  intro: `You can cancel what you bought from Levuche within ${CANCEL_DAYS} days of paying and get all your money back. You don’t need a reason, and it doesn’t matter if your page is live.`,
  // The law's own words for both buttons: keep them as they are.
  button: 'Withdraw from contract here',
  confirm: 'Confirm withdrawal',
  busy: 'Sending…',
  keep: 'Keep it',
  sheetTitle: 'Cancel and get your money back?',
  money: `We send everything you paid for it back to the card you paid with, usually within ${REFUND_WORKDAYS} working days.`,
  until: (paidAt: string | null) =>
    paidAt
      ? `Paid on ${dayWords(paidAt)}. You can cancel until ${lastDay(paidAt)}.`
      : `You can cancel within ${CANCEL_DAYS} days of paying.`,
  asked: (at: string) =>
    `You cancelled this on ${dayWords(at)}. We send your money back, usually within ${REFUND_WORKDAYS} working days, and it works until then.`,
  closed: (at: string) =>
    `You cancelled this on ${dayWords(at)}, and we wrote to you about it.`,
  done: (email: string) =>
    `Cancelled. We sent a confirmation to ${email}, and your money is on its way back within ${REFUND_WORKDAYS} working days.`,
  doneNoEmail:
    'Cancelled. We couldn’t send the confirmation email, so keep a picture of this screen, or write to us and we’ll confirm it.',
  gone: 'That can’t be cancelled here any more. Reload the page to see what can.',
  unknown:
    'What you bought can’t be checked right now, so nothing was cancelled. Try again in a moment, or write to us.',
  /** On the screen itself, when the list can't be read. */
  cantShow:
    'What you bought can’t be shown right now. Reload this page in a moment.',
} as const;
