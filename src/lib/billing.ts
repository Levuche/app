// Paying for a site (#19). Each site is bought once, through a Buildbase
// add-on on the site's workspace that switches on the `site` feature. The
// add-on, its price and its terms are set in Buildbase (Billing > Add-ons),
// never here. These helpers take no Buildbase client, so they can be tested
// on their own; src/lib/sites.ts and the publish actions call Buildbase.
import type { IAddOnOffer, IWorkspace } from '@buildbase/sdk';
import { minorDigits } from './currency.ts';

/** Buy (owner and admins) and receipts (owner and admins): permissions.ts. */
export { BILLING_MANAGE, BILLING_VIEW } from './permissions.ts';

/** The Buildbase feature a site's add-on switches on. */
export const SITE_FEATURE = 'site';

/**
 * The Buildbase feature the "no badge" add-on switches on (#8): with it a
 * page may hide the floating "Get your own page" badge. Billed yearly; its
 * price and terms are set in Buildbase (Billing > Add-ons), never here.
 */
export const NO_BADGE_FEATURE = 'no-badge';

/**
 * Whether the workspace holds the `site` feature, as Buildbase composed its
 * entitlement. Anything short of an explicit yes is no: a workspace with no
 * entitlement (an older server) or a lapsed one can't go live.
 */
export const isPaid = (workspace: Pick<IWorkspace, 'entitlement'>) =>
  workspace.entitlement?.features?.[SITE_FEATURE] === true;

/**
 * Whether a page is bought, in the words Settings (Payment) and Home (#699)
 * both show, so the two never differ.
 */
export const paidWords = (paid: boolean) =>
  paid ? 'Bought' : 'Not bought yet';

/** Where those words lead: Payment, open, in the page's Settings. */
export const paymentHref = (workspaceId: string) =>
  `/sites/${workspaceId}/settings?open=payment#payment`;

/**
 * The Buildbase feature that lets a site have several pages (#6), paid once.
 * A site not bought yet gets it with `site` in one add-on; one that already
 * went live with a page buys whichever add-on Buildbase sells it.
 */
export const PAGES_FEATURE = 'pages';

/** Whether the workspace holds the `pages` feature: an explicit yes only. */
export const hasPages = (workspace: Pick<IWorkspace, 'entitlement'>) =>
  workspace.entitlement?.features?.[PAGES_FEATURE] === true;

/**
 * What a site with `pages` pages has to buy before it goes live: several
 * pages (`pages`), one page (`site`), or nothing more (null). Building in
 * the draft is always free.
 */
export function mustBuyFor(
  { paid, pagesOwned }: { paid: boolean; pagesOwned: boolean },
  pages: number
): typeof SITE_FEATURE | typeof PAGES_FEATURE | null {
  if (pages > 1 && !pagesOwned) return PAGES_FEATURE;
  // Several pages already held, and the page itself refunded: only the page
  // is missing, never both again.
  return paid ? null : SITE_FEATURE;
}

/**
 * What the Publish page offers about buying a page not bought yet (#19),
 * so the same page is never sold twice from there:
 * - `buy`: the Buy box;
 * - `confirming`: back from paying (`?done=paid`) before Buildbase has
 *   switched the page on, so no second checkout is offered;
 * - `cant-check`: Buildbase sent no entitlement for the page (`known`
 *   false), so whether it is bought isn't known and it isn't sold.
 * A bought page needs none of them: null.
 */
export type BuyStep = 'buy' | 'confirming' | 'cant-check';

export function buyStep({
  paid,
  known,
  done,
}: {
  paid: boolean;
  known: boolean;
  done: string | undefined;
}): BuyStep | null {
  if (paid) return null;
  if (!known) return 'cant-check';
  return done === 'paid' ? 'confirming' : 'buy';
}

/**
 * The add-on that switches `feature` on, among those Buildbase offers a
 * workspace: one that can be bought now if there is one. Found by what it
 * grants, so its slug, name and price can change in Buildbase.
 */
export function addOnOffer(
  offers: readonly IAddOnOffer[],
  feature: string,
  /** Whether the page is bought already: only `pages` is sold either way. */
  { paid = false }: { paid?: boolean } = {}
) {
  const grants = offers.filter((offer) => grantsFeature(offer, feature));
  // One page's button never sells several (#6): the add-on with both is
  // another price. Several pages for a page not bought yet need both.
  const fits =
    feature === SITE_FEATURE
      ? grants.filter((offer) => !grantsFeature(offer, PAGES_FEATURE))
      : feature === PAGES_FEATURE && !paid
        ? grants.filter((offer) => grantsFeature(offer, SITE_FEATURE))
        : // The one without the page again comes first, when there is one.
          feature === PAGES_FEATURE
          ? [...grants].sort(
              (a, b) =>
                Number(grantsFeature(a, SITE_FEATURE)) -
                Number(grantsFeature(b, SITE_FEATURE))
            )
          : grants;
  return fits.find((offer) => offer.purchasable) ?? fits[0] ?? null;
}

const grantsFeature = (offer: Pick<IAddOnOffer, 'items'>, feature: string) =>
  offer.items.some(
    (item) => item.itemSlug === feature && item.itemKind === 'feature'
  );

/** The add-on that switches the `site` feature on (#19). */
export const siteOffer = (offers: readonly IAddOnOffer[]) =>
  addOnOffer(offers, SITE_FEATURE);

/**
 * A price in a currency's smallest unit (cents), as people read it, with
 * the digits it's charged in (currency.ts, #1216).
 */
export function formatPrice(price: { amount: number; currency: string }) {
  const currency = price.currency.toUpperCase();
  const digits = minorDigits(currency);
  const amount = price.amount / 10 ** digits;
  // "$9", not "$9.00", when the price is whole; "$12.50" stays as it is.
  const shown = Number.isInteger(amount) ? 0 : digits;
  try {
    return new Intl.NumberFormat('en', {
      style: 'currency',
      currency,
      minimumFractionDigits: shown,
      maximumFractionDigits: shown,
    }).format(amount);
  } catch {
    return `${amount.toFixed(digits)} ${currency}`;
  }
}

/**
 * A price in major units, as analytics wants it: 9 for 900 cents, 900 for
 * 900 yen. Two decimals when the currency isn't known.
 */
export function priceValue(price: { amount: number; currency: string }) {
  return price.amount / 10 ** minorDigits(price.currency);
}

/** The outcome of a buy from a place where Levuche sells nothing. */
export const NOT_SOLD_HERE = 'not-sold-here';
/** What the creator reads then (closed-here.ts). */
export const NOT_SOLD_HERE_WORDS =
  'Levuche doesn’t sell in your country or region, so nothing was charged.';

/** The outcome of a buy whose price isn't the one its button showed. */
export const PRICE_CHANGED = 'price-changed';
/** What the creator reads then, above the price as it is now. */
export const PRICE_CHANGED_WORDS =
  'The price is different now, so nothing was charged. Check it below, then buy when you’re ready.';

/**
 * A price as its buy button sends it with the press ("inr 90000"), so the
 * server never opens a checkout for another amount or currency than the
 * creator saw: someone may have the page open while a price is changed, or
 * travel with it.
 */
export const shownPrice = (price: { amount: number; currency: string }) =>
  `${price.currency.toLowerCase()} ${price.amount}`;

/** Why an add-on can't be bought now, in words for the creator. */
export function whyNotForSale(
  offer: Pick<IAddOnOffer, 'reason'> | null,
  feature: string = SITE_FEATURE
) {
  if (feature === PAGES_FEATURE)
    return 'Buying several pages isn’t open right now. Remove the pages beside Home to publish, or keep them in your draft for later.';
  if (offer?.reason === 'max_per_subject_reached')
    return 'This page has already been bought. If it still says it isn’t, reload in a moment.';
  return 'Buying a page isn’t open right now, so this one can’t go live yet. Your draft and preview link still work.';
}

const INTERVALS: Record<string, string> = {
  monthly: 'a month',
  quarterly: 'every three months',
  yearly: 'a year',
};

/** What buying the add-on costs and for how long, or null with no price. */
export function priceWords(
  offer: Pick<IAddOnOffer, 'price' | 'shape' | 'validityDays'>
) {
  if (!offer.price) return null;
  const price = formatPrice(offer.price);
  if (offer.shape === 'lifetime') return `${price}, paid once`;
  if (offer.shape === 'one_time' && offer.validityDays === 365)
    return `${price} a year`;
  if (offer.shape === 'one_time' && offer.validityDays)
    return `${price} for ${offer.validityDays} days`;
  if (offer.shape === 'recurring' && offer.price.interval)
    return `${price} ${INTERVALS[offer.price.interval] ?? `each ${offer.price.interval}`}`;
  return price;
}

/**
 * What Buildbase said when it refused to start a checkout, from the error
 * the SDK throws (a plain Error with Buildbase's `message`, plus the HTTP
 * `status` and, for most refusals, a machine-readable `code`). For the log.
 */
export function checkoutRefusal(error: unknown) {
  const e = (error ?? {}) as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
    reason?: unknown;
  };
  return {
    status: typeof e.status === 'number' ? e.status : null,
    code: typeof e.code === 'string' ? e.code : null,
    reason: typeof e.reason === 'string' ? e.reason : null,
    message:
      typeof e.message === 'string' ? e.message : String(error ?? 'unknown'),
  };
}

/**
 * A short, safe tag for the refusal to carry in the page address (?why=):
 * Buildbase's code, else the HTTP status. Never its message, so a link
 * can't make the page say anything.
 */
export function refusalTag(refusal: {
  status: number | null;
  code: string | null;
}) {
  if (refusal.code && /^[A-Z][A-Z0-9_]{0,59}$/.test(refusal.code))
    return refusal.code;
  if (refusal.status && refusal.status >= 100 && refusal.status <= 599)
    return String(refusal.status);
  return null;
}

const REFUSALS: Record<string, string> = {
  STRIPE_NOT_CONNECTED: 'Payments aren’t set up for Levuche yet.',
  TAX_SETTING_UNAVAILABLE:
    'The payment service couldn’t be reached just now. Try again in a minute.',
  STRIPE_CATALOG_SYNCING:
    'The price is still being set up. Try again in a minute.',
  IDEMPOTENCY_KEY_REUSED: 'That checkout was already used. Reload the page.',
  SUBSCRIPTION_CURRENCY_MISMATCH:
    'This page is billed in another currency than the price.',
  RETURN_URL_REQUIRED: 'The checkout has nowhere to send you back to.',
};

/**
 * The line the Publish page shows when the checkout didn't open (?done=
 * not-bought), with Buildbase's reason when the address carries one.
 */
export function whyNoCheckout(tag: string | undefined) {
  const base = 'The checkout didn’t open.';
  const safe = tag && /^([A-Z][A-Z0-9_]{0,59}|\d{3})$/.test(tag) ? tag : null;
  if (!safe) return `${base} Reload the page and try again.`;
  const known = REFUSALS[safe];
  const said = /^\d{3}$/.test(safe)
    ? `Buildbase answered with error ${safe}`
    : `Buildbase said ${safe}`;
  return known
    ? `${base} ${known} (${said}.)`
    : `${base} ${said}. Reload the page and try again, and if it happens again, send us that code.`;
}
