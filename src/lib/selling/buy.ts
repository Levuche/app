/*
 * /buy/<section id> on a creator's page (#190): what the buy page decides
 * each time it opens, because a live page is cached and never repaints
 * (levuche-selling rule 11). Plain data and functions with no ui code, so
 * the sites Worker and node's test runner share them; the Worker's reads
 * and Buildbase calls are in sites/src/buy.ts.
 *
 * Only the published section and its pinned Put on sale press count: the
 * price a buyer pays is the one the creator confirmed, and anything that
 * differs (a new price, a removed item) reads as not on sale, never as a
 * checkout at another price.
 */
import type { BuyStateCode } from '../selling-copy.ts';
import { saidYesToNews, saidYesToReminder } from './buyer-news.ts';
import { callOf, slotsOf } from './calls.ts';
import { cardCurrent, modeOf, type SaleCard } from './current.ts';
import type { LiveItem } from './gates.ts';
import {
  amountFits,
  cardFor,
  priceTerms,
  readLivePrice,
  typedAmount,
} from './price-terms.ts';
import {
  itemSellOf,
  pickRefusal,
  PRODUCT_CURRENCY_SHOWN,
  PRODUCT_MEMBERSHIP_SHOWN,
  SECTION_ITEM_TYPES,
  SECTION_PRICE_MODES,
} from './products.ts';
import {
  MEMBERSHIP_TABLE,
  MEMBERSHIP_TYPE,
  membershipOf,
  type MembershipTerms,
  readMembership,
} from './memberships.ts';
import {
  readService,
  SERVICE_TYPE,
  serviceOf,
  type ServiceTerms,
} from './services.ts';
import { readShipItem, type ShipItem } from './ship-buy.ts';
import { isShipped, readItemShipping, shippedVariant } from './shipped.ts';

/** A section id as the address holds it (ui's ids, and the editor's). */
const BLOCK_ID = /^[A-Za-z0-9_-]{1,100}$/;

/** The section id in a site path such as "buy/b1", or null. */
export function buyBlockId(path: string): string | null {
  const match = /^buy\/([^/]+)$/.exec(path);
  return match && BLOCK_ID.test(match[1]) ? match[1] : null;
}

/** The buy page's address on a site, from its base (no slash at the end). */
export const buyPath = (base: string, blockId: string) =>
  `${new URL(base).pathname.replace(/\/+$/, '')}/buy/${blockId}`;

/**
 * A version's pinned Put on sale presses as a page preview draws them
 * (#1280): each section's confirmed price, as the live page shows it
 * (the sites Worker's forSale), with a link that goes nowhere, since a
 * preview is only a picture: to the page it's on (`here`, a path). ui takes
 * a buy link only as a path, and draws "Not on sale right now" for any other.
 * By section id.
 */
export function previewSales(
  pinned: readonly (SaleCard & { blockId: string })[],
  here: string
): Record<
  string,
  {
    amount: number;
    currency: string;
    buyHref: string;
    priceMode?: 'pwyw';
    minimum?: number | null;
    maximum?: number | null;
    choices?: string | null;
    minutes?: number;
    service?: ServiceTerms;
    membership?: MembershipTerms;
  }
> {
  return Object.fromEntries(
    pinned.map((sale) => [
      sale.blockId,
      {
        amount: sale.amount,
        currency: sale.currency,
        buyHref: `${here}#preview`,
        ...(sale.priceMode === 'pwyw'
          ? {
              priceMode: 'pwyw' as const,
              minimum: sale.minimum ?? null,
              maximum: sale.maximum ?? null,
            }
          : {}),
        ...(sale.choices ? { choices: sale.choices } : {}),
        // A call's length, as its press confirmed it (#369).
        ...(sale.minutes ? { minutes: sale.minutes } : {}),
        ...pinnedService(sale),
        ...pinnedMembership(sale),
      },
    ])
  );
}

/** A service's confirmed packages, deposit and delivery time (#348). */
export function pinnedService(sale: SaleCard): { service?: ServiceTerms } {
  const service = serviceOf(sale);
  return service ? { service } : {};
}

/** A membership's confirmed tiers, prices and trial (#346). */
export function pinnedMembership(sale: SaleCard): {
  membership?: MembershipTerms;
} {
  const membership = membershipOf(sale);
  return membership ? { membership } : {};
}

/**
 * A draft's sections, each membership with the tiers and prices its latest
 * press confirmed (`presses`, oldest first), so the preview shows one that
 * isn't live yet. One never pressed is left as it is.
 */
export function withConfirmedTiers<
  B extends { id: string; type: string; props: object },
>(
  blocks: readonly B[],
  presses: readonly (SaleCard & { blockId: string })[]
): B[] {
  return blocks.map((block) => {
    if (block.type !== MEMBERSHIP_TABLE) return block;
    const press = presses.findLast((one) => one.blockId === block.id);
    const terms = press && membershipOf(press);
    return terms
      ? {
          ...block,
          props: {
            ...block.props,
            [PRODUCT_MEMBERSHIP_SHOWN]: terms,
            [PRODUCT_CURRENCY_SHOWN]: press.currency.toUpperCase(),
          },
        }
      : block;
  });
}

/** A section of a published page, as the version's snapshot keeps it. */
export interface PublishedBlock {
  id: string;
  type: string;
  props?: unknown;
}

/** A selling section's type: one with item types it takes. */
export const isSellingType = (type: string) =>
  Object.hasOwn(SECTION_ITEM_TYPES, type);

/**
 * The published selling section with this id, on any page of the
 * version, or null: a section only in the draft is never for sale.
 */
export function publishedSellingBlock(
  pages: readonly { blocks: readonly PublishedBlock[] }[],
  blockId: string
): PublishedBlock | null {
  for (const page of pages)
    for (const block of page.blocks)
      if (block.id === blockId && isSellingType(block.type)) return block;
  return null;
}

/** What one buy press needs from Buildbase's item, at the pinned price. */
export interface BuyItem {
  title: string;
  /**
   * The item's summary as the seller wrote it (#1038), for the buy page
   * when the section has no words of its own; empty when none.
   */
  summary: string;
  /** The seller's name in Buildbase; empty when none is stored. */
  sellerName: string;
  /** The item's refund text, as the seller wrote it. */
  refundPolicy: string;
  /** Countries buyers must be in, when the item names any. */
  buyerCountries: readonly string[];
  /** Units left of the pinned variant; null when stock isn't counted. */
  available: number | null;
  /**
   * Whether the item is sold out as a whole. A shipped product's sizes sell
   * out one by one (ship-buy.ts allSoldOut), so it's false for one.
   */
  soldOut: boolean;
  /** A shipped product (#400): its options and limits; null otherwise. */
  ship: ShipItem | null;
  /** The seller's id in Buildbase, for its shipping rates; null when none. */
  sellerId: string | null;
  /**
   * Units left of each variant, null when not counted: for a service's
   * packages (#395), any of which the buyer may pick.
   */
  stock: Readonly<Record<string, number | null>>;
}

/**
 * The buy page's state from what it read. `open` only when every switch
 * is on, the section was published with a press and the item sells that
 * press's variant at that price now.
 */
export function buyState({
  open,
  sale,
  section,
  item,
}: {
  /** sellingOpen, and the site not paused. */
  open: boolean;
  /** The pinned press for the section, or null. */
  sale: SaleCard | null;
  /** The section's `sell` as published. */
  section: PublishedBlock | null;
  /** The item as Buildbase has it now; null when gone or unpublished. */
  item: LiveItem | null;
}): 'open' | BuyStateCode {
  if (!open) return 'not-taking-orders';
  if (!sale || !section) return 'not-on-sale';
  const sell = itemSellOf((section.props as Record<string, unknown>)?.sell);
  if (
    !sell ||
    sell.itemId !== sale.itemId ||
    sell.variantId !== sale.variantId ||
    sell.priceId !== sale.priceId ||
    !item ||
    item.id !== sale.itemId
  )
    return 'not-on-sale';
  const price = item.variants
    .find((one) => one.id === sale.variantId)
    ?.prices.find((one) => one.id === sale.priceId);
  // The same price on the same terms: a fixed amount, or pay what you
  // want's minimum, suggested amount and maximum (#357).
  const terms = price && priceTerms(price);
  // A paid section never sells a free price, a Free download only a free
  // one, and never a free item limited to some countries (#365).
  const modes = Object.hasOwn(SECTION_PRICE_MODES, section.type)
    ? SECTION_PRICE_MODES[section.type as keyof typeof SECTION_PRICE_MODES]
    : [];
  if (
    !price ||
    !terms ||
    !modes.includes(terms.priceMode) ||
    pickRefusal(item, modes) ||
    !cardCurrent(sale, cardFor(item, sale.variantId, price, terms))
  )
    return 'not-on-sale';
  return 'open';
}

/** Whether a section's sale is a free claim (#365): the claim page. */
export const isClaim = (sale: SaleCard | null) =>
  sale !== null && modeOf(sale) === 'free';

/**
 * The claim page's hidden field (#343 decision 8, ui's BuySummary
 * `honeypot`): a person never sees or fills it, so a claim with it filled
 * is a bot's. It gets the same "Check your email" page as a real claim,
 * and Buildbase is never called.
 */
export const HONEYPOT_FIELD = 'website';

/** Whether a posted claim filled the hidden field. */
export function honeypotFilled(form: FormData): boolean {
  const value = form.get(HONEYPOT_FIELD);
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * The key of the short per-email claim limit (#343 decision 8): the page
 * and a sha256 of the email, lower-cased. The email itself is never kept
 * (rule 5); the limiter holds the hash only for its window.
 */
export async function claimEmailKey(
  scope: string,
  email: string
): Promise<string> {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase());
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return `${scope}:${[...hash].map((one) => one.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Whether the buyer's country may buy, when the item names countries: a
 * buyer outside them, or one whose country isn't known, may not.
 */
export function soldHere(
  countries: readonly string[],
  buyerCountry: string | null
): boolean {
  if (!countries.length) return true;
  if (!buyerCountry) return false;
  const here = buyerCountry.toUpperCase();
  return countries.some((one) => one.toUpperCase() === here);
}

/**
 * Why a buyer can't buy, beyond the states every buy page has: the item
 * isn't sold in their country, or they are its seller.
 */
export type BuyNote =
  'not-sold-here' | 'own-product' | 'claimed-already' | 'already-member';

/**
 * The problem codes of Buildbase's refusal when the same email claims a
 * free item again (the variant's per-buyer limit, #1279): 422
 * CHECKOUT_REFUSED with `buyer_limit_reached`, which Buildbase counts
 * against the buyer's earlier orders, guests included. The two older
 * guesses stay until the dev check in #366 sees the real refusal.
 */
export const CLAIMED_AGAIN_PROBLEMS: readonly string[] = [
  'buyer_limit_reached',
  'per_buyer_limit',
  'per_buyer_limit_reached',
];

/**
 * A refusal code that reads as a per-buyer limit on a claim (#1279), for
 * when Buildbase's own code isn't one of CLAIMED_AGAIN_PROBLEMS: none of
 * its documented codes names the limit yet. [dev check #366]
 */
const LIMIT_LIKE =
  /per[_-]?buyer|buyer[_-]?limit|limit[_-]?reached|already[_-]?(claimed|owned|bought|holds?)/i;

/** What a checkout refusal from Buildbase means for the buyer. */
export type CheckoutRefusal =
  | BuyStateCode
  | BuyNote
  /** A call's time went meanwhile (#370): pick another. */
  | 'slot-taken'
  /** The email didn't pass Buildbase's check: draw the form again. */
  | 'email'
  /** No way to send it to the picked country (#400): draw it again. */
  | 'no-shipping'
  /** Anything else: a busy-style answer with a way to try again. */
  | 'failed';

/** One field Buildbase's refusal names. */
export interface CheckoutProblem {
  code?: string;
  path?: string;
}

/**
 * The problems that say a time can't be booked (#370): too soon or too far
 * ahead by now, or not one of the item's times. The buyer picks another.
 * `slot_not_bookable` isn't one: the item has no times at all.
 */
const SLOT_PROBLEMS = new Set([
  'slot_required',
  'slot_invalid',
  'slot_too_soon',
  'slot_too_far',
]);

/** The codes that say the seller can't take this sale now. */
const NOT_TAKING = new Set([
  'SELLER_CANNOT_SELL',
  'SELLING_UNAVAILABLE',
  'GUESTS_NOT_ALLOWED',
  'LIVE_SELLING_NOT_ALLOWED',
  'OWN_STORE_NOT_READY',
]);

/** The problem codes that say no rate can send the order (#400). */
const NO_SHIPPING = [
  'shipping_no_rate',
  'shipping_no_common_country',
  'shipping_quote_required',
];

/**
 * Buildbase's guest checkout refusals ({ code, problems }), as the buyer's
 * state. Never names Stripe, a review or a reason (#190). On a free claim
 * (`claim`), a limit-style code or problem, or a conflict (409) no other
 * code explains, reads as claimed already (#1279): the buyer is told to
 * check their email, never sent to pay.
 */
export function checkoutRefusal(
  status: number,
  code: string | null,
  problems: readonly CheckoutProblem[] = [],
  claim = false
): CheckoutRefusal {
  if (
    code === 'SLOT_UNAVAILABLE' ||
    problems.some((one) => one.code && SLOT_PROBLEMS.has(one.code))
  )
    return 'slot-taken';
  if (code === 'OUT_OF_STOCK') return 'sold-out';
  if (code === 'BUY_OWN_ITEM') return 'own-product';
  if (code === 'ITEM_NOT_FOUND') return 'not-on-sale';
  if (code && NOT_TAKING.has(code)) return 'not-taking-orders';
  if (code === 'TOO_MANY_OPEN_CHECKOUTS') return 'payments-open';
  if (status === 429) return 'busy';
  if (
    claim &&
    (LIMIT_LIKE.test(code ?? '') ||
      problems.some((one) => LIMIT_LIKE.test(one.code ?? '')) ||
      status === 409)
  )
    return 'claimed-already';
  if (code === 'CHECKOUT_REFUSED' || status === 400) {
    const named = (want: string) => problems.some((one) => one.code === want);
    if (NO_SHIPPING.some(named)) return 'no-shipping';
    // A rate by weight and a size with none: the seller's to put right.
    if (named('shipping_weight_missing')) return 'not-taking-orders';
    if (named('buyer_country_outside') || named('buyer_country_unknown'))
      return 'not-sold-here';
    if (named('tax_not_ready')) return 'not-taking-orders';
    if (CLAIMED_AGAIN_PROBLEMS.some(named)) return 'claimed-already';
    if (problems.some((one) => one.path === 'email')) return 'email';
    return 'not-on-sale';
  }
  return 'failed';
}

/**
 * The checkout hosts a 303 may send a buyer to, from the Worker's setting
 * (CHECKOUT_HOSTS, comma-separated). Hosts only: no scheme, path or port.
 */
export function checkoutHosts(setting: string | undefined): string[] {
  return (setting ?? '')
    .split(',')
    .map((one) => one.trim().toLowerCase())
    .filter((one) => /^[a-z0-9.-]{1,253}$/.test(one));
}

/**
 * The checkout address Buildbase answered, when its host is allowed: https
 * on an allowed host, or http on localhost for the tests. Else null, and
 * the buyer is never sent there.
 */
export function allowedCheckout(
  url: unknown,
  hosts: readonly string[]
): string | null {
  if (typeof url !== 'string') return null;
  const parsed = URL.parse(url);
  if (!parsed || parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (!hosts.includes(host)) return null;
  const local = host === 'localhost' && parsed.protocol === 'http:';
  if (parsed.protocol !== 'https:' && !local) return null;
  return parsed.href;
}

/**
 * A buyer's name and email from the form, trimmed, or what's wrong; and
 * whether they ticked the boxes for the seller's emails and a reminder, to
 * draw them as left.
 */
export function buyerOf(form: FormData): {
  values: { name: string; email: string; news?: true; remind?: true };
  invalid: { name?: boolean; email?: boolean };
} {
  const text = (key: string) => {
    const value = form.get(key);
    return typeof value === 'string' ? value.trim() : '';
  };
  const name = text('name').slice(0, 200);
  const email = text('email').slice(0, 254);
  const invalid: { name?: boolean; email?: boolean } = {};
  if (!name || name.length > 100) invalid.name = true;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid.email = true;
  return {
    values: {
      name,
      email,
      ...(saidYesToNews(form) ? { news: true } : {}),
      ...(saidYesToReminder(form) ? { remind: true } : {}),
    },
    invalid,
  };
}

/**
 * What a buyer pays, in minor units: the confirmed price, or for pay what
 * you want the amount they typed, held to the press's minimum and maximum
 * (the same as Buildbase's now, buyState checked). What's wrong otherwise.
 */
export function buyerAmount(
  form: FormData,
  sale: SaleCard
): { amount: number } | { invalid: 'not-an-amount' | 'too-low' | 'too-high' } {
  // A free claim pays 0 and takes no amount from the form (#365).
  if (modeOf(sale) === 'free') return { amount: 0 };
  if (sale.priceMode !== 'pwyw') return { amount: sale.amount };
  const amount = typedAmount(form.get('amount'), sale.currency);
  if (amount === null) return { invalid: 'not-an-amount' };
  const fits = amountFits(sale, amount);
  return fits === 'fits' ? { amount } : { invalid: fits };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Buildbase's item (items.get) as the buy page needs it: the item the
 * state compares, and what the page shows. Null when it can't be bought
 * (not published or unlisted) or the answer isn't an item.
 */
export function readBuyItem(
  body: unknown,
  variantId: string
): { live: LiveItem; buy: BuyItem } | null {
  if (!isRecord(body) || typeof body._id !== 'string') return null;
  if (body.status !== 'published' && body.status !== 'unlisted') return null;
  const seller = isRecord(body.seller) ? body.seller : {};
  const subject = isRecord(seller.subject) ? seller.subject : {};
  const variants = (Array.isArray(body.variants) ? body.variants : []).filter(
    isRecord
  );
  const typeKey = typeof body.typeKey === 'string' ? body.typeKey : '';
  const shipped = isShipped(typeKey);
  const live: LiveItem = {
    id: body._id,
    title: typeof body.title === 'string' ? body.title : '',
    typeKey,
    seller: { type: String(subject.type ?? ''), id: String(subject.id ?? '') },
    // A call's times (#369), for its length, zone and rules.
    ...(callOf(body) ? { call: callOf(body) } : {}),
    // Custom work (#348): compared with what its press confirmed.
    ...(body.typeKey === SERVICE_TYPE ? { service: readService(body) } : {}),
    // A membership (#346): the same.
    ...(body.typeKey === MEMBERSHIP_TYPE
      ? { membership: readMembership(body) }
      : {}),
    variants: variants.map((variant) => ({
      id: String(variant.id ?? ''),
      ...slotsOf(variant),
      prices: (Array.isArray(variant.prices) ? variant.prices : [])
        .filter(isRecord)
        .filter((price) => price.retired !== true)
        .map(readLivePrice),
      ...(shipped ? shippedVariant(variant) : {}),
    })),
    ...(shipped ? { ships: readItemShipping(body) } : {}),
  };
  const leftOf = ({ stock }: Record<string, unknown>) =>
    isRecord(stock) &&
    stock.mode !== 'unlimited' &&
    typeof stock.available === 'number'
      ? stock.available
      : null;
  const stock = Object.fromEntries(
    variants.map((one) => [String(one.id ?? ''), leftOf(one)])
  );
  const available = stock[variantId] ?? null;
  const countries = Array.isArray(body.buyerCountries)
    ? body.buyerCountries.filter(
        (one): one is string =>
          typeof one === 'string' && /^[A-Za-z]{2}$/.test(one)
      )
    : [];
  // A free item can't have them (#365): buyState refuses its claim.
  live.buyerCountries = countries;
  return {
    live,
    buy: {
      title: live.title,
      summary: typeof body.summary === 'string' ? body.summary.trim() : '',
      sellerName:
        typeof seller.displayName === 'string' ? seller.displayName.trim() : '',
      refundPolicy:
        typeof body.refundPolicy === 'string' ? body.refundPolicy.trim() : '',
      buyerCountries: countries,
      available,
      // A service is sold out once every package is (#395).
      soldOut: live.service
        ? Object.values(stock).every((left) => left !== null && left < 1)
        : !shipped && available !== null && available < 1,
      stock,
      ship: shipped ? readShipItem(body) : null,
      sellerId:
        typeof seller.id === 'string' && /^[a-f0-9]{24}$/.test(seller.id)
          ? seller.id
          : null,
    },
  };
}
