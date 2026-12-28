// /buy/<section id> on a creator's page (#190): the checkout summary, and
// the press that starts Buildbase's guest checkout and sends the buyer on
// to pay. Decided each time it opens and never kept, because the live page
// is cached and never repaints (levuche-selling rule 11). Only a section
// published with a Put on sale press sells, at the price that press
// confirmed: anything that differs reads as not on sale, and no checkout
// starts. The buyer's name and email go to Buildbase and nowhere else:
// never kept here, never logged. Their own browser keeps the form for an
// hour, for the way back from the payment page (kept-form.ts). The
// checkout starts on Buildbase's server route with the org key and the
// buyer's own address (#350), so its guest limits count each buyer, not
// this Worker. A tip (#361) may carry the fan's optional private message:
// kept in tip_messages by order id only once Buildbase started the
// checkout, never with their name or email. The buyer's tick for the
// seller's emails (#279) is kept the same way, in buyer_consents. Where
// each order came from (page, section, version, texts shown) is kept in
// order_origins; losing that row never stops a sale.
//
// Something shipped (#400) asks for its options, how many and the country
// first (src/lib/selling/ship-buy.ts), with the seller's own rates read
// beside the item. Update posts `refresh=1`, which only draws the form
// again. The street address is typed on the payment page: this Worker is
// never sent one.
//
// A Free download's section (#365) makes the same page a claim page: no
// price, "Get it free", a hidden field bots fill (a claim with it filled
// gets the check-your-email page and never reaches Buildbase), our per-IP
// limit and a short per-email limit keyed by a hash of the email, then a
// fresh read of the item, then Buildbase's free claim. After a claim the
// owner's FREE_CLAIM_DELIVERY decides: "Check your email" (the token is
// never on screen) or straight to the order page.
//
// A Booking section that sells a call (#370) first shows the free times,
// each a link (`?slot=`), then the same form for the time picked. Times are
// Buildbase's, kept at most 30 seconds; the press reads them again and
// books only one still free, held by Buildbase while the buyer pays. A free
// call has no payment and lands on its order page, where the booking is.
//
// A discount code (#263) is asked for only while the page has one that
// works, or an address brings one (`?code=`). Apply posts `code_check=1`,
// which only draws the form again with the new price; the press checks it
// once more and sends it along (codes.ts).
//
// However often a form is pressed, it's one order: each carries a mark of
// its own (src/lib/selling/buy-nonce.ts), from which the press makes the
// checkout's Idempotency-Key. Buildbase then answers a second press with
// the first one's checkout, and Levuche's own rows are kept once by order.
import type { D1Database } from '@cloudflare/workers-types';
import type { SiteSnapshot } from '../../src/lib/db.ts';
import { hasCheckoutPolicies } from '../../src/lib/legal.ts';
import type { PinnedPolicy } from '../../src/lib/policy-pins.ts';
import type { SaleCard } from '../../src/lib/selling/current.ts';
import { CALL_TYPE, type CallTimes } from '../../src/lib/selling/calls.ts';
import { sellingDb } from '../../src/lib/selling/db.ts';
import { noteFirstOrder } from '../../src/lib/selling/first-order.ts';
import type { LiveItem } from '../../src/lib/selling/gates.ts';
import {
  allowedCheckout,
  type BuyItem,
  type BuyNote,
  buyerAmount,
  buyerOf,
  buyPath,
  buyState,
  checkoutHosts,
  type CheckoutProblem,
  checkoutRefusal,
  claimEmailKey,
  HONEYPOT_FIELD,
  honeypotFilled,
  isClaim,
  publishedSellingBlock,
  readBuyItem,
  soldHere,
} from '../../src/lib/selling/buy.ts';
import {
  newNonce,
  NONCE_FIELD,
  pressKey,
  readNonce,
} from '../../src/lib/selling/buy-nonce.ts';
import {
  FREE_CLAIM_DELIVERY,
  type FreeClaimDelivery,
} from '../../src/lib/selling/decisions.ts';
import {
  asksToStart,
  buyerAllowed,
  buyerPlaceOf,
} from '../../src/lib/selling/buyer-countries.ts';
import {
  buyAmount,
  type PriceTerms,
  termsOf,
} from '../../src/lib/selling/price-terms.ts';
import {
  CARD_CONSENT,
  CARD_WORDING_VERSION,
  readServiceForm,
  SERVICE_FORM_BYTES,
  type ServiceInvalid,
  serviceSummary,
  type ServiceSummary,
  type ServiceValues,
  START_CONSENT,
  START_WORDING_VERSION,
} from '../../src/lib/selling/service-buy.ts';
import { serviceOrderStore } from '../../src/lib/selling/service-orders.ts';
import { productPriceWords } from '../../src/lib/selling/service-words.ts';
import {
  type MembershipInvalid,
  type MembershipSummary,
  membershipSummary,
  type MembershipValues,
  pickedIn,
  readMembershipForm,
  RENEWS_CONSENT,
  RENEWS_WORDING_VERSION,
} from '../../src/lib/selling/membership-buy.ts';
import {
  MEMBERSHIP_TYPE,
  membershipOf,
} from '../../src/lib/selling/memberships.ts';
import {
  memberExtrasOn,
  type MemberExtrasEnv,
} from '../../src/lib/selling/member-extras.ts';
import { buyerAccountsSecret } from '../../src/lib/selling/buyer-access.ts';
import { membershipsOfEmail } from './members.ts';
import { serviceOf, tierOf } from '../../src/lib/selling/services.ts';
import {
  allSoldOut,
  canShip,
  checkShipPress,
  NOTHING_PICKED,
  readShipPick,
  SEEN_PRICE,
  type ShipFacts,
  type ShipOrder,
  type ShipPick,
  type ShipView,
  shipView,
} from '../../src/lib/selling/ship-buy.ts';
import {
  CODE_APPLY,
  CODE_FIELD,
  CODE_SEEN,
  type CodeBox,
  type CodeCheck,
  type CodeLine,
  cleanCode,
  codeRefusedAt,
  codeTyped,
  fullCode,
  takesCodes,
  withCode,
  withoutCode,
} from '../../src/lib/selling/codes.ts';
import {
  isShipped,
  readRates,
  readTypeShipping,
  SHIPPED_TYPE,
  type Shipping,
} from '../../src/lib/selling/shipped.ts';
import {
  asksToRemind,
  buyerEmailsOn,
  NEWS_CONSENT,
  NEWS_WORDING_VERSION,
  REMINDER_CONSENT,
  REMINDER_WORDING_VERSION,
  saidYesToNews,
  saidYesToReminder,
} from '../../src/lib/selling/buyer-news.ts';
import {
  BACK_QUERY,
  backTo,
  keepForm,
  keptForm,
} from '../../src/lib/selling/kept-form.ts';
import {
  type MailFromSellerEnv,
  mailFromSellerOn,
  orderMailFrom,
} from '../../src/lib/selling/mail-from.ts';
import {
  cardText,
  newsText,
  reminderText,
  renewsText,
  startText,
} from '../../src/lib/selling/consent-texts.ts';
import {
  type OrderMetadataEnv,
  orderMetadataOn,
  originMetadata,
  originOf,
  recordOrderOrigin,
} from '../../src/lib/selling/order-origins.ts';
import { recordBuyerConsent } from '../../src/lib/selling/records.ts';
import { sellerOf } from '../../src/lib/selling/seller-rows.ts';
import {
  discountCodesOn,
  readKillSwitch,
  sellingOpen,
} from '../../src/lib/selling/switches.ts';
import {
  cleanTipMessage,
  prefilledAmount,
  TIP_MESSAGE_FIELD,
  TIP_TYPE,
  tipMessageStore,
} from '../../src/lib/selling/tips.ts';
import {
  BUYER_SELLING_WORDS,
  type BuyStateCode,
} from '../../src/lib/selling-copy.ts';
import {
  buyerZone,
  type CallView,
  dateIn,
  DAYS_READ_MAX,
  type FreeTime,
  pageOf,
  readFreeTimes,
  readPlaces,
  readSlot,
  SLOT_FIELD,
  timesAround,
  timesHref,
  timesRange,
  utcDay,
} from '../../src/lib/selling/times.ts';
import { siteName } from '../../src/lib/sharing.ts';
import { countryName } from '../../src/lib/stats-words.ts';
import { checkCode, drawCode, forgetCodes, visitorNetwork } from './codes.ts';
import type { RateLimit } from './forms.ts';
import { buyersBase, type Located, type SitesConfig } from './locate.ts';
import { withoutQueries } from './log.ts';
import { referralFor, visitRef, withRef } from './owner-affiliates.ts';

export interface BuyEnv
  extends OrderMetadataEnv, MailFromSellerEnv, MemberExtrasEnv {
  DB: D1Database;
  /** "on" where selling is built in (the first of its three switches). */
  SELLING?: string;
  /** "on" where a page's own affiliates are switched on (app#1018). */
  OWNER_AFFILIATES?: string;
  /** "on" where creators' discount codes are switched on (#263). */
  DISCOUNT_CODES?: string;
  /**
   * The org key (`<orgId>:<secret>`), a Worker secret: it reads items and
   * starts guest checkouts, so its API role creates marketplace_orders.
   */
  BUILDBASE_API_TOKEN?: string;
  BUILDBASE_SERVER_URL?: string;
  /**
   * The hosts a buyer may be sent to pay on, comma-separated, such as
   * Stripe's checkout host. A checkout address on any other host is never
   * followed: the buyer sees "not taking orders" instead.
   */
  CHECKOUT_HOSTS?: string;
  /**
   * How long an item read is kept, in seconds: 60 unless set; 0 in tests.
   * A call's free times are kept as long, but never over 30.
   */
  BUY_ITEM_CACHE_SECONDS?: string;
  /** Checkout starts from one visitor: missing in local dev and tests. */
  BUY_LIMITER?: RateLimit;
  /**
   * Free claims from one email to one page (#365), keyed by a hash of the
   * email, never the email: missing in local dev and tests.
   */
  CLAIM_LIMITER?: RateLimit;
  /**
   * What a claim answers on a local Worker, "email" or "right-away", so
   * the tests and the e2e run try both. Read only on localhost; a deployed
   * Worker always follows FREE_CLAIM_DELIVERY.
   */
  TEST_CLAIM_DELIVERY?: string;
  /**
   * The buyer's country on a local Worker, for the e2e run, whose
   * `cf.country` is wherever the machine is. Read only on localhost;
   * never set on a deployed Worker.
   */
  TEST_BUYER_COUNTRY?: string;
  /**
   * "on" where creators can email buyers (#279): the buy page then asks,
   * with an unticked box (src/lib/selling/buyer-news.ts).
   */
  BUYER_EMAILS?: string;
  /** Copies of those emails in a UTC day over every page; 1,000 unless set. */
  BUYER_EMAILS_PER_DAY?: string;
}

const DEFAULT_SERVER = 'https://api.console.buildbase.app';
const TIMEOUT_MS = 8000;

/** While the same press is still being worked on: ask again, this often. */
const IN_PROGRESS_TRIES = 5;
const IN_PROGRESS_WAIT_MS = 1000;
/** The most orders of one form already paid that a press looks past. */
const PAID_TRIES = 10;

/**
 * What may differ between two presses of one form without the buyer doing
 * anything: their network, the page's version, an affiliate's click, where
 * the payment page leads back to, and who the emails are from.
 */
const MAY_DIFFER = [
  'buyerIp',
  'buyerIpCountry',
  'buyerCountry',
  'referral',
  'cancelUrl',
  'humanChecked',
  'metadata',
  'mailFrom',
];

/** The buyer's view of /buy, for render.buy. */
export interface BuyView {
  /**
   * 'open', a state every buy page has, or why this buyer can't buy;
   * 'check-email' after a free claim (#365).
   */
  state: 'open' | BuyStateCode | BuyNote | 'check-email';
  /**
   * A Free download's claim page (#365): no price, "Get it free", and the
   * hidden field (`honeypot`, its name) a person never fills.
   */
  claim?: { honeypot: string };
  title: string;
  image: string | null;
  detail: string | null;
  /**
   * The confirmed price, as it will be charged; null when not open. For
   * pay what you want, amount is the least a buyer pays, and the buyer
   * types their own between minimum and maximum (#357).
   */
  price: ({ amount: number; currency: string } & Partial<PriceTerms>) | null;
  /**
   * The price in the buyer's words: "$5.00", or "Pay what you want, from
   * $1.00" (#1038). Empty when not open.
   */
  priceLine?: string;
  seller: string;
  refundText: string;
  /** The form's address, a path on this site. */
  action: string;
  /** Try again's address when busy: the form as it was, where it's kept. */
  retry?: string;
  /** The form's own mark (buy-nonce.ts), wherever a form is drawn. */
  nonce?: string;
  values?: {
    name?: string;
    email?: string;
    amount?: string;
    message?: string;
    /** A service's package and answers (#395), as sent. */
    service?: ServiceValues;
    /** A membership's plan (#382), as sent. */
    membership?: MembershipValues;
    /** They ticked the box for the seller's emails: drawn as they left it. */
    news?: true;
  };
  /**
   * Pay what you want: ui's amount box, from the price and what the buyer
   * typed (buyAmount); none for a fixed price or when not open.
   */
  amount?: ReturnType<typeof buyAmount>;
  invalid?: {
    name?: boolean;
    email?: boolean;
    /** Pay what you want: why the typed amount can't be charged. */
    amount?: 'not-an-amount' | 'too-low' | 'too-high';
    /** A tip's message past TIP_MESSAGE_MAX characters (#361). */
    message?: boolean;
    /** A group session's places, more than the time has left (#370). */
    places?: boolean;
    /** A service's package or answers that can't be taken (#395). */
    service?: ServiceInvalid;
    /** A membership's plan or its box (#382). */
    membership?: MembershipInvalid;
  };
  /** A call (#370): its free times, or the time picked. */
  call?: CallView;
  /**
   * Custom work (#395): the packages, deposit, delivery time and the
   * creator's questions, as its press confirmed them.
   */
  service?: ServiceSummary;
  /** A membership (#382): its plans, how it renews and the box. */
  membership?: MembershipSummary;
  /** The section sells a tip (#361): "Your tip" and the message box. */
  tip?: boolean;
  /** Something shipped (#400): its options, how many, country and shipping. */
  ship?: ShipView;
  /** The box for the seller's emails (#279); never on a free claim. */
  news?: boolean;
  /** The box for one reminder if they don't finish paying (#279). */
  remind?: boolean;
  /** The box for a discount code (#263), and what the code does. */
  code?: CodeBox;
}

/** What a form's code is checked against (#263). */
interface CodesAsked {
  /** Null while nothing is picked; 'deposit' for what takes no code. */
  line: CodeLine | 'deposit' | null;
  /** False when the page has no code: an address with one isn't asked about. */
  any: boolean;
  /** What shipping costs once a code takes this much off; none, not shipped. */
  ships?: (off: number) => ShipView;
}

/** What serve.ts answers with. */
export type BuyAnswer =
  /** No such section was published: the site's own "no page". */
  | { kind: 'missing' }
  /** Refused before anything was read: a status and nothing drawn. */
  | { kind: 'refused'; status: number }
  /** The buy page, drawn for this buyer alone. */
  | {
      kind: 'page';
      status: number;
      view: BuyView;
      cookies?: string[];
      /** An open form that asks for a code, before it says what it does. */
      codes?: CodesAsked;
    }
  /** On to pay. `cookies` keep the form for the way back (kept-form.ts). */
  | { kind: 'pay'; location: string; cookies?: string[] };

/** A sale card, with the id of the Put on sale press that made it. */
export type PinnedSale = SaleCard & { pressId: string };

/** The sale cards a version was published with, by section id. */
export async function versionSales(
  db: D1Database,
  siteId: string,
  version: number
): Promise<Map<string, PinnedSale>> {
  const { results } = await db
    .prepare(
      `SELECT c.id AS pressId, c.block_id AS blockId, c.item_id AS itemId,
       c.variant_id AS variantId, c.price_id AS priceId, c.amount,
       c.currency, c.type_key AS typeKey, c.price_mode AS priceMode,
       c.minimum, c.suggested, c.maximum, c.choices, c.minutes, c.service,
       c.membership
       FROM version_sales p
       JOIN sale_confirmations c ON c.id = p.confirmation_id
       WHERE p.site_id = ?1 AND p.version = ?2`
    )
    .bind(siteId, version)
    .all<PinnedSale & { blockId: string }>();
  return new Map(results.map(({ blockId, ...card }) => [blockId, card]));
}

/**
 * The page's own row: its switch (sites.selling_allowed, staff haven't
 * turned it off), and whether it has a discount code that works (#263).
 */
async function readSite(db: D1Database, siteId: string) {
  const row = await db
    .prepare(
      `SELECT selling_allowed AS allowed, codes_until AS codesUntil
       FROM sites WHERE id = ?1`
    )
    .bind(siteId)
    .first<{ allowed: 0 | 1; codesUntil: string | null }>();
  return {
    allowed: row?.allowed === 1,
    hasCodes: (row?.codesUntil ?? '') > new Date().toISOString(),
  };
}

/**
 * The org key's parts, or null when it isn't set, or when no checkout host
 * is: then a press could start an order the buyer is never sent to pay.
 */
function orgKey(env: BuyEnv): OrgKey | null {
  return checkoutHosts(env.CHECKOUT_HOSTS).length ? orgOf(env) : null;
}

/**
 * The org's id and Buildbase's address, from the org key; null when it
 * isn't set. The order page (#191) needs no checkout host: it reads an
 * order a buyer already has.
 */
export function orgOf(
  env: Pick<BuyEnv, 'BUILDBASE_API_TOKEN' | 'BUILDBASE_SERVER_URL'>
) {
  const token = env.BUILDBASE_API_TOKEN?.trim();
  const at = token?.indexOf(':') ?? -1;
  if (!token || at < 1) return null;
  return {
    orgId: token.slice(0, at),
    token,
    server: (env.BUILDBASE_SERVER_URL || DEFAULT_SERVER).replace(/\/+$/, ''),
  };
}

/** The org key's parts, and where Buildbase is. */
export type OrgKey = NonNullable<ReturnType<typeof orgOf>>;

/** A session for the org key, kept until shortly before it ends. */
let session: { id: string; until: number; token: string } | null = null;

async function sessionFor(key: OrgKey) {
  if (session && session.token === key.token && session.until > Date.now())
    return session.id;
  const answer = await fetch(`${key.server}/api/v1/public/token/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ token: key.token }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!answer.ok)
    throw new Error(`Buildbase token exchange (${answer.status})`);
  const body = (await answer.json()) as {
    sessionId?: unknown;
    expiresIn?: unknown;
  };
  if (typeof body.sessionId !== 'string' || !body.sessionId)
    throw new Error('Buildbase token exchange (shape)');
  const seconds = typeof body.expiresIn === 'number' ? body.expiresIn : 300;
  session = {
    id: body.sessionId,
    token: key.token,
    until: Date.now() + Math.max(0, seconds - 60) * 1000,
  };
  return session.id;
}

/** Item reads, kept a short while per isolate, so a busy page asks less. */
const items = new Map<
  string,
  { until: number; read: { live: LiveItem; buy: BuyItem } | null }
>();

/** Sellers' shipping (#400), kept as long as an item read. */
const shippings = new Map<string, { until: number; read: Shipping | null }>();
/** Reads of free times (#370), by item, variant and first day. */
const freeTimes = new Map<string, { until: number; read: FreeTime[] }>();
/** The most reads of times kept at once: addresses name the days. */
const TIMES_KEPT = 500;
const TIMES_SECONDS = 30;

/** Forgets what this isolate keeps: for tests. */
export function forgetBuyReads() {
  session = null;
  items.clear();
  shippings.clear();
  freeTimes.clear();
  forgetCodes();
}

/** How long a read is kept, in milliseconds. */
function keepFor(env: Pick<BuyEnv, 'BUY_ITEM_CACHE_SECONDS'>) {
  const seconds = Number(env.BUY_ITEM_CACHE_SECONDS ?? 60);
  return Number.isFinite(seconds) ? Math.max(0, seconds) * 1000 : 60000;
}

/**
 * One read of Buildbase's public API, with the org key's session; with a
 * `body`, one it takes as a POST.
 */
async function publicGet(
  key: OrgKey,
  path: string,
  body?: unknown,
  retry = true
): Promise<Response> {
  const answer = await fetch(`${key.server}/api/v1/public${path}`, {
    headers: {
      'x-session-id': await sessionFor(key),
      accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined
      ? {}
      : { method: 'POST', body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // A session that ended early: exchange the key again, once.
  if (answer.status === 401 && retry) {
    session = null;
    return publicGet(key, path, body, false);
  }
  return answer;
}

/** What a buyer's code does to a line, asked of Buildbase (codes.ts). */
const codeOn = (
  { request, env, siteId }: Pick<BuyAsk, 'request' | 'env' | 'siteId'>,
  key: OrgKey,
  code: string,
  line: CodeLine | 'deposit' | null
): Promise<CodeCheck | 'later' | null> | CodeCheck | 'later' => {
  if (!code) return { refusal: 'unknown' };
  if (line === null) return 'later';
  if (line === 'deposit') return { refusal: 'deposit' };
  return checkCode({
    siteId,
    code,
    line,
    keep: keepFor(env),
    // As many as presses to buy, counted apart from them, and for all pages
    // together: every page's checks share one limit at Buildbase.
    mayAsk: async () =>
      !env.BUY_LIMITER ||
      (
        await env.BUY_LIMITER.limit({
          key: `code:${visitorNetwork(request.headers.get('CF-Connecting-IP') ?? '')}`,
        })
      ).success,
    send: (path, body) => publicGet(key, path, body),
  });
};

/**
 * Where and how a seller ships (#400): the countries the item type allows
 * and the seller's own rates, which the server route answers for the org
 * key (its API role reads marketplace_items). Null when the type is gone
 * or ships somewhere Levuche's pages don't sell to (readTypeShipping).
 */
async function readShipping(
  env: BuyEnv,
  key: OrgKey,
  sellerId: string
): Promise<Shipping | null> {
  const keep = keepFor(env);
  const kept = shippings.get(sellerId);
  if (keep && kept && kept.until > Date.now()) return kept.read;
  const [type, rates] = await Promise.all([
    publicGet(key, `/item-types/${SHIPPED_TYPE}`),
    fetch(
      `${key.server}/api/v1/server/commerce/shipping-rates?sellerId=${sellerId}`,
      {
        headers: {
          Authorization: `Bearer ${key.token}`,
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    ),
  ]);
  if (!type.ok && type.status !== 404)
    throw new Error(`Buildbase item type (${type.status})`);
  if (!rates.ok) throw new Error(`Buildbase shipping rates (${rates.status})`);
  const rules = type.ok ? readTypeShipping(await type.json()) : null;
  const list = readRates(await rates.json());
  if (!list) throw new Error('Buildbase shipping rates (shape)');
  const read = rules ? { ...rules, rates: list } : null;
  if (keep) shippings.set(sellerId, { until: Date.now() + keep, read });
  return read;
}

/** The item as Buildbase has it now; null when gone or not buyable. */
export async function readItem(
  env: Pick<BuyEnv, 'BUY_ITEM_CACHE_SECONDS'>,
  key: OrgKey,
  sale: Pick<SaleCard, 'itemId' | 'variantId'>,
  /** A press reads the item afresh (#361, #365), once its form and limits pass. */
  fresh = false
) {
  const keep = keepFor(env);
  const kept = items.get(sale.itemId);
  if (!fresh && keep && kept && kept.until > Date.now()) return kept.read;
  const answer = await publicGet(
    key,
    `/items/${encodeURIComponent(sale.itemId)}`
  );
  let read: { live: LiveItem; buy: BuyItem } | null = null;
  if (answer.ok) read = readBuyItem(await answer.json(), sale.variantId);
  else if (answer.status !== 404)
    throw new Error(`Buildbase item (${answer.status})`);
  if (keep) items.set(sale.itemId, { until: Date.now() + keep, read });
  return read;
}

/**
 * A call's free times (#370) over the 31 days from a moment's day, for the
 * length the sale confirmed. None when Buildbase no longer books the item.
 */
export async function readTimes(
  env: Pick<BuyEnv, 'BUY_ITEM_CACHE_SECONDS'>,
  key: OrgKey,
  sale: Pick<SaleCard, 'itemId' | 'variantId'>,
  at: number,
  /** The press, and a time just taken, read past what's kept. */
  fresh = false
): Promise<FreeTime[]> {
  const from = utcDay(at);
  const seconds = Number(env.BUY_ITEM_CACHE_SECONDS ?? TIMES_SECONDS);
  const keep = Number.isFinite(seconds)
    ? Math.min(TIMES_SECONDS, Math.max(0, seconds)) * 1000
    : TIMES_SECONDS * 1000;
  const name = `${sale.itemId}:${sale.variantId}:${from}`;
  const kept = freeTimes.get(name);
  const now = Date.now();
  let read = !fresh && kept && kept.until > now ? kept.read : null;
  if (!read) {
    const query = new URLSearchParams({
      from: new Date(from).toISOString(),
      to: new Date(from + DAYS_READ_MAX * 86_400_000).toISOString(),
      variantId: sale.variantId,
    });
    const answer = await publicGet(
      key,
      `/items/${encodeURIComponent(sale.itemId)}/slots?${query}`
    );
    if (answer.ok) read = readFreeTimes(await answer.json());
    else if (answer.status === 404 || answer.status === 422) read = [];
    if (!read) throw new Error(`Buildbase free times (${answer.status})`);
    if (freeTimes.size >= TIMES_KEPT) freeTimes.clear();
    if (keep) freeTimes.set(name, { until: now + keep, read });
  }
  // A kept read may hold a time that has started since.
  return read.filter((one) => Date.parse(one.start) > now);
}

/** The section's own words and picture, for the summary. */
function sectionShows(props: unknown) {
  const own =
    typeof props === 'object' && props !== null
      ? (props as Record<string, unknown>)
      : {};
  const text = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : null;
  const image =
    typeof own.image === 'string'
      ? own.image
      : typeof (own.image as { src?: unknown } | null)?.src === 'string'
        ? (own.image as { src: string }).src
        : null;
  return {
    title: text(own.title),
    detail: text(own.detail),
    image: image && /^https:\/\//.test(image) ? image : null,
  };
}

/** Where a form or answer came from: only this page may start a checkout. */
export function fromThisSite(request: Request, url: URL) {
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') return false;
  const origin = request.headers.get('Origin');
  return origin === url.origin;
}

const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data'];

/** The buyer's form, or null when it isn't one or is too big. */
export async function readForm(
  request: Request,
  most = 8192
): Promise<FormData | null> {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim();
  if (!type || !FORM_TYPES.includes(type.toLowerCase())) return null;
  const length = Number(request.headers.get('Content-Length') ?? 0);
  // A tip's message (#361) takes up to 300 characters, each up to 4 bytes
  // and more once form-encoded: room for it beside the name and email.
  // A service's answers (#395) take more: SERVICE_FORM_BYTES.
  if (length > most) return null;
  try {
    return await request.formData();
  } catch {
    return null;
  }
}

interface BuyAsk {
  request: Request;
  url: URL;
  env: BuyEnv & SitesConfig;
  site: Located;
  siteId: string;
  version: number;
  snapshot: SiteSnapshot;
  /** The written policies this page version shows (#10). */
  policies: readonly PinnedPolicy[];
  blockId: string;
}

/** The answer to GET or POST /buy/<section id> on a live site. */
export async function serveBuy(ask: BuyAsk): Promise<BuyAnswer> {
  let sent: ReturnType<typeof readForm> | undefined;
  /** The posted form, read once however often it's asked for. */
  const formOnce = (most?: number) => (sent ??= readForm(ask.request, most));
  const answered = await answerBuy(ask, formOnce);
  if (answered.kind !== 'page') return answered;
  const { codes, ...answer } = answered;
  if (answer.view.state === 'open' && !answer.view.call?.pick) {
    const form = await (ask.request.method === 'POST'
      ? formOnce()
      : formLeft(ask));
    const key = orgOf(ask.env)!;
    const { token } = key;
    // The mark it had while that's fresh, so a press sent before counts.
    const mark = await readNonce(token, form?.get(NONCE_FIELD));
    if (codes && !answer.view.code) {
      // What the box held wins over the address, also when it was emptied.
      const typed = codeTyped(
        form ? form.get(CODE_FIELD) : ask.url.searchParams.get(CODE_FIELD)
      );
      const code = cleanCode(typed);
      let found: Awaited<ReturnType<typeof codeOn>> = null;
      if (typed) {
        // Only from an address, so nobody's link makes this ask Buildbase
        // about a page that has no code at all.
        found =
          codes.any || form
            ? await codeOn(ask, key, code, codes.line)
            : { refusal: 'unknown' };
        // Back from a payment page: the last use may be held by this very
        // buyer's checkout, and only the next press can tell.
        if (
          ask.request.method !== 'POST' &&
          mark?.round === 0 &&
          found &&
          found !== 'later' &&
          'refusal' in found &&
          found.refusal === 'used-up'
        )
          found = null;
      }
      answer.view = typed
        ? drawCode(answer.view, code || typed, found, codes)
        : { ...answer.view, code: { value: '' } };
    }
    const nonce = mark?.round === 0 ? mark.nonce : await newNonce(token);
    return { ...answer, view: { ...answer.view, nonce } };
  }
  if (answer.view.state !== 'busy') return answer;
  // Busy: Try again brings back what was typed. What's kept already stays
  // kept for a visit on the way back; a press keeps what it sent, its mark
  // and a call's time included.
  const again = {
    ...answer,
    view: {
      ...answer.view,
      // In the zone the buyer sees a call's times in.
      retry: timesHref(backTo(answer.view.action), {
        tz: ask.url.searchParams.get('tz') ?? undefined,
      }),
    },
  };
  if (ask.request.method !== 'POST')
    return ask.url.searchParams.get(BACK_QUERY) === '1' ? again : answer;
  const form = await formOnce(SERVICE_FORM_BYTES);
  const cookies = form
    ? await keepForm(form, keptAt(ask.url, ask.site, ask.blockId))
    : [];
  return cookies.length ? { ...again, cookies } : answer;
}

/** On the way back (`?back=1`), the form kept in the buyer's browser. */
const formLeft = async ({ request, url }: Pick<BuyAsk, 'request' | 'url'>) =>
  url.searchParams.get(BACK_QUERY) === '1'
    ? keptForm(request.headers.get('Cookie'))
    : null;

/** Where a form is kept: the buy page it was typed on, and nowhere else. */
const keptAt = (url: URL, site: Located, blockId: string) => ({
  path: buyPath(site.base, blockId),
  secure: url.protocol === 'https:',
});

async function answerBuy(
  asking: BuyAsk,
  formOnce: (most?: number) => ReturnType<typeof readForm>
): Promise<BuyAnswer> {
  const {
    request,
    url,
    env,
    site,
    siteId,
    version,
    snapshot,
    policies,
    blockId,
  } = asking;
  const post = request.method === 'POST';
  if (post && !fromThisSite(request, url))
    return { kind: 'refused', status: 403 };

  // Only a section in the live version: one in the draft is never for sale.
  const section = publishedSellingBlock(snapshot.pages, blockId);
  if (!section) return { kind: 'missing' };
  const [sales, { allowed, hasCodes }, killSwitchOn] = await Promise.all([
    versionSales(env.DB, siteId, version),
    readSite(env.DB, siteId),
    readKillSwitch(env.DB),
  ]);
  const sale = sales.get(blockId) ?? null;
  // Custom work (#395): everything its press confirmed.
  const service = serviceOf(sale);
  // A membership (#382): the tiers, prices and trial its press confirmed.
  const membership = membershipOf(sale);
  // Where the buyer is, from their connection.
  const place = buyerPlaceOf(
    url.hostname === 'localhost' && env.TEST_BUYER_COUNTRY
      ? { country: env.TEST_BUYER_COUNTRY }
      : (request as { cf?: unknown }).cf
  );
  const buyerCountry = place.country;
  // Custom work for a buyer with 14 days to cancel: they ask for it to
  // start now, in the form's box.
  const start = service !== null && asksToStart(buyerCountry);
  const shows = sectionShows(section.props);
  const path = buyPath(site.base, blockId);
  // The affiliate whose link brought this buyer (app#1024): it stays on the
  // form's own address, so a press, a mistake drawn again and a cancelled
  // payment all keep it.
  const ref = visitRef(env, url);
  // Whether this takes a discount code (#263): something with one price,
  // paid at once.
  const takesCode =
    discountCodesOn({
      SELLING: env.SELLING,
      DISCOUNT_CODES: env.DISCOUNT_CODES,
    }) &&
    sale !== null &&
    sale.typeKey !== TIP_TYPE &&
    // Not yet: its first payment may be a free trial's.
    !membership &&
    !isClaim(sale) &&
    takesCodes({ mode: sale.priceMode ?? 'fixed' }) &&
    !service?.tiers.every((one) => one.depositBps !== null);
  // A code the address brings stays on it, so a call's times keep it.
  const linkCode = takesCode ? cleanCode(url.searchParams.get(CODE_FIELD)) : '';
  let asksCode = takesCode && (hasCodes || linkCode !== '');
  // So does one typed on a call's form, or its box emptied.
  const typedOnCall =
    takesCode && post && sale.typeKey === CALL_TYPE
      ? (await formOnce())?.get(CODE_FIELD)
      : null;
  const action = withCode(
    withRef(path, ref),
    typeof typedOnCall === 'string'
      ? cleanCode(codeTyped(typedOnCall))
      : linkCode
  );
  // The order page (#191), on the address the buyer is on: the same as the
  // site's base, but for the local and test servers' plain http.
  const orderPath = `${path.slice(0, -`/buy/${blockId}`.length)}/order`;
  // A page with its own domain has its orders on its levuche.page address.
  const ordersAt = buyersBase(site, env);
  const orderHref =
    ordersAt === site.base ? `${url.origin}${orderPath}` : `${ordersAt}/order`;
  // The page's name, as its tab and share card have it: the seller's name
  // when Buildbase's item has none, and the product's when the section
  // has no title.
  const pageName = siteName(snapshot.pages, site.handle);
  // One reminder of a checkout left unpaid (#279): asked only where it shows.
  const mayRemind = asksToRemind(env, {
    claim: isClaim(sale),
    tip: sale?.typeKey === TIP_TYPE,
    legal: snapshot.legal,
  });
  const view = (
    state: BuyView['state'],
    read: { live: LiveItem; buy: BuyItem } | null,
    extra: Partial<BuyView> = {}
  ): BuyView => {
    const built: BuyView = {
      state,
      title: read?.buy.title || shows.title || pageName,
      image: shows.image,
      // The section's own words, or the product's summary (#1038).
      detail: shows.detail || read?.buy.summary || null,
      price:
        state === 'open' && sale
          ? {
              amount: sale.amount,
              currency: sale.currency,
              ...(sale.priceMode === 'pwyw' ? termsOf(sale) : {}),
            }
          : null,
      seller: read?.buy.sellerName || pageName,
      refundText: read?.buy.refundPolicy ?? '',
      action,
      ...(sale?.typeKey === TIP_TYPE ? { tip: true } : {}),
      ...(isClaim(sale)
        ? { claim: { honeypot: HONEYPOT_FIELD } }
        : state === 'open' && buyerEmailsOn(env)
          ? { news: true }
          : {}),
      ...(state === 'open' && mayRemind ? { remind: true } : {}),
      ...extra,
    };
    const priced: BuyView = {
      ...built,
      priceLine: built.price
        ? productPriceWords(
            { ...built.price, service, ...(membership ? { membership } : {}) },
            BUYER_SELLING_WORDS.price
          )
        : '',
      ...(service && built.price && read
        ? {
            service: serviceSummary(
              service,
              built.price.currency,
              read.buy.stock,
              BUYER_SELLING_WORDS.service.buy,
              built.values?.service?.variant,
              start
            ),
          }
        : {}),
    };
    if (membership && built.price)
      priced.membership = membershipSummary(
        membership,
        built.price.currency,
        BUYER_SELLING_WORDS.membership,
        built.seller,
        built.values?.membership ?? pickedIn(url, membership)
      );
    // A group session's price is for each place, said beside it (#370).
    if (built.call?.places && priced.priceLine && !isClaim(sale))
      priced.priceLine = BUYER_SELLING_WORDS.call.each(priced.priceLine);
    const amount = buyAmount(built.price, built.values?.amount);
    return amount ? { ...priced, amount } : priced;
  };
  /** The shipped pick that was drawn last (#400), once it's whole. */
  let shipLine: CodeLine | null = null;
  let shipsAt: ((off: number) => ShipView) | undefined;
  /** What a code comes off: what the form drawn says is bought. */
  const codeLine = (extra: Partial<BuyView>): CodesAsked['line'] => {
    if (!sale || extra.ship) return shipLine;
    const { itemId, currency } = sale;
    if (!service)
      return {
        itemId,
        currency,
        variantId: sale.variantId,
        priceId: sale.priceId,
        amount: sale.amount,
        quantity: extra.call?.places?.value ?? 1,
      };
    const tier = tierOf(service, extra.values?.service?.variant || null);
    return tier && tierLine(tier, { itemId, currency });
  };
  const page = (
    state: BuyView['state'],
    read: { live: LiveItem; buy: BuyItem } | null,
    status = 200,
    extra: Partial<BuyView> = {}
  ): Extract<BuyAnswer, { kind: 'page' }> => ({
    kind: 'page',
    status,
    view: view(state, read, extra),
    ...(state === 'open' && asksCode && !extra.call?.pick
      ? {
          codes: {
            line: codeLine(extra),
            any: hasCodes,
            ...(extra.ship ? { ships: shipsAt } : {}),
          },
        }
      : {}),
  });

  // After a free claim (#365): "Check your email", drawn from nothing the
  // claim answered, so the order's token is never on the page. Anyone may
  // open it: it says only that the link went to the email given. It names
  // the seller as the claim form did (#1280): the item's seller, from the
  // cached read, or the page's name when that can't be read.
  if (!post && isClaim(sale) && url.searchParams.get('claimed') === '1') {
    const claimKey = orgKey(env);
    const known =
      claimKey && sale
        ? await readItem(env, claimKey, sale, false).catch(() => null)
        : null;
    return page('check-email', known);
  }

  const open = sellingOpen(
    { sellingAllowed: allowed },
    { env: { SELLING: env.SELLING }, killSwitchOn }
  );
  const key = orgKey(env);
  if (!open || !key || !sale)
    return page(open && key ? 'not-on-sale' : 'not-taking-orders', null);

  let read: { live: LiveItem; buy: BuyItem } | null;
  try {
    // The cached read first, also on a press: the fresh read waits until
    // the form and the rate limit have passed, so a stream of empty
    // presses can't each cost a Buildbase read.
    read = await readItem(env, key, sale, false);
  } catch (error) {
    console.error(
      'The buy page could not read its item',
      withoutQueries(String(error))
    );
    return page('busy', null, 503);
  }
  const state = buyState({ open, sale, section, item: read?.live ?? null });
  if (state !== 'open') return page(state, read);
  // The buyer is told they agree to the seller's Terms and Refund policy,
  // so a page without both takes no orders (app#815). A pasted link was
  // checked as safe when it was saved; isLegalHref still checks it's https.
  if (
    !hasCheckoutPolicies(
      snapshot.legal,
      policies.map((one) => one.kind),
      () => true
    )
  )
    return page('not-taking-orders', read);
  // What a press meets when there's none left. The last one may be the
  // buyer's own, held by the same press a moment ago, and only Buildbase can
  // tell: it's still asked, and this is the answer when it refuses.
  let gone: BuyAnswer | null = read!.buy.soldOut
    ? page('sold-out', read)
    : null;
  // Back from the payment page, or Try again: the form as it was left, kept
  // in the buyer's own browser. While its mark is fresh, what's gone may be
  // held by its own press: it's drawn all the same, and the press asks.
  const left = post ? null : await formLeft({ request, url });
  const mine =
    left !== null &&
    (await readNonce(key.token, left.get(NONCE_FIELD)))?.round === 0;
  if (gone && !post && !mine) return gone;
  // Levuche's own list first, by what's sold (buyer-countries.ts), then the
  // item's own.
  if (
    buyerCountry === null ||
    !buyerAllowed(place, { free: isClaim(sale), typeKey: sale.typeKey }) ||
    !soldHere(read!.buy.buyerCountries, buyerCountry)
  )
    return page('not-sold-here', read);
  // A membership (#382) is seen and cancelled under Your purchases: where
  // buyers can't sign in, nobody could stop paying.
  if (
    sale.typeKey === MEMBERSHIP_TYPE &&
    !buyerAccountsSecret(env as unknown as Record<string, unknown>)
  )
    return page('not-taking-orders', read);
  // Something shipped (#400): what it can be sent with, and a page that
  // ships says how in its own Shipping and returns policy.
  const shipped = isShipped(sale.typeKey);
  let shipping: Shipping | null = null;
  if (shipped) {
    if (!policies.some((one) => one.kind === 'shipping'))
      return page('not-taking-orders', read);
    try {
      shipping = read!.buy.sellerId
        ? await readShipping(env, key, read!.buy.sellerId)
        : null;
    } catch (error) {
      console.error(
        'The buy page could not read how its seller ships',
        withoutQueries(String(error))
      );
      return page('busy', read, 503);
    }
  }
  // A call (#370): the buyer picks one of its free times first.
  const call = sale.typeKey === CALL_TYPE ? read!.live.call : undefined;
  if (sale.typeKey === CALL_TYPE && !call) return page('not-on-sale', read);
  const booking = call
    ? callPages({
        call,
        minutes: sale.minutes ?? call.slotMinutes,
        zone: buyerZone(
          url.searchParams.get('tz'),
          (request as { cf?: { timezone?: unknown } }).cf?.timezone,
          call.timeZone
        ),
        action,
        read: (at, fresh) => readTimes(env, key, sale, at, fresh),
      })
    : null;
  /** The free times again, for a call whose time went, or was never picked. */
  const pickAgain = async (
    slot: string | null,
    status: number
  ): Promise<BuyAnswer> => {
    try {
      const pick = await booking!.pick({ slot, taken: slot !== null });
      return pick
        ? page('open', read, status, { call: pick })
        : page('no-times', read);
    } catch (error) {
      console.error(
        'The buy page could not read its times',
        withoutQueries(String(error))
      );
      return page('busy', read, 503);
    }
  };
  if (booking && !post) {
    // Try again after a press that got no answer: its time shows as still
    // picked, since it may be that very press that holds it.
    const held = mine ? readSlot(left!.get(SLOT_FIELD)) : null;
    if (held && Date.parse(held) > Date.now())
      return page('open', read, 200, {
        values: buyerOf(left!).values,
        call: booking.picked(
          { start: held, remaining: call!.seats },
          readPlaces(left!.get('quantity'), call!.seats) ?? undefined
        ),
      });
    const asked = url.searchParams.get('slot');
    try {
      const picked = readSlot(asked);
      const free = picked ? await booking.find(picked) : null;
      if (free) return page('open', read, 200, { call: booking.picked(free) });
      const pick = await booking.pick({
        slot: picked,
        taken: asked !== null,
        from: url.searchParams.get('from'),
        day: url.searchParams.get('day'),
      });
      return pick
        ? page('open', read, 200, { call: pick })
        : page('no-times', read);
    } catch (error) {
      console.error(
        'The buy page could not read its times',
        withoutQueries(String(error))
      );
      return page('busy', read, 503);
    }
  }
  const shipFacts = (gone: string | null = null, held = false): ShipFacts => ({
    live: read!.live,
    ship: read!.buy.ship!,
    sale,
    shipping: shipping!,
    buyerCountries: read!.buy.buyerCountries,
    here: buyerCountry,
    gone,
    held,
  });
  if (shipped) {
    if (!shipping || !canShip(shipFacts()))
      return page('not-taking-orders', read);
    if (allSoldOut(shipFacts())) gone = page('sold-out', read);
    if (gone && !post && !mine) return gone;
  }
  const drawShip = (
    pick: ShipPick,
    problem: Parameters<typeof shipView>[4] = {},
    gone: string | null = null
  ) => {
    if (!shipped) return {};
    // Shipping goes by what's paid for the goods, so a code can end free
    // shipping: said here, as Buildbase works it out for the payment page.
    const shipsFor = (off: number) =>
      shipView(
        { ...shipFacts(gone, mine), off },
        pick,
        BUYER_SELLING_WORDS.checkout.ship,
        countryName,
        problem
      );
    const ship = shipsFor(0);
    if (asksCode) {
      shipsAt = shipsFor;
      // At the price just drawn, whatever the address said before.
      const whole = checkShipPress(shipFacts(gone, true), {
        ...pick,
        seen: ship.seen,
      });
      shipLine =
        'order' in whole
          ? {
              itemId: sale.itemId,
              currency: sale.currency,
              variantId: whole.order.variantId,
              priceId: whole.order.priceId,
              amount: whole.order.amount,
              quantity: whole.order.quantity,
            }
          : null;
    }
    return { ship };
  };
  // A preset's link (`?amount=`, #361) only fills the box in: the press
  // posts what the box holds, and that is checked again below.
  if (!post) {
    // The form as it was left. Nothing in it is checked until the next
    // press, and what's sold and at what price is read as ever.
    if (left) {
      const typedText = (field: string, most: number) => {
        const value = left.get(field);
        return typeof value === 'string' ? value.slice(0, most) : '';
      };
      const amount = sale.priceMode === 'pwyw' ? typedText('amount', 20) : '';
      const message =
        sale.typeKey === TIP_TYPE ? typedText(TIP_MESSAGE_FIELD, 2000) : '';
      const typed = service
        ? readServiceForm(left, service, start).values
        : null;
      const joining =
        membership &&
        readMembershipForm(left, membership, sale.currency).values;
      // Their package can be picked again, even the last one.
      const { live, buy } = read!;
      const stock =
        mine && typed?.variant
          ? { ...buy.stock, [typed.variant]: null }
          : buy.stock;
      return page('open', { live, buy: { ...buy, stock } }, 200, {
        values: {
          ...buyerOf(left).values,
          ...(amount ? { amount } : {}),
          ...(message ? { message } : {}),
          ...(typed ? { service: typed } : {}),
          ...(joining ? { membership: joining } : {}),
        },
        ...drawShip(
          shipped ? readShipPick(left, read!.buy.ship!, null) : NOTHING_PICKED
        ),
      });
    }
    const prefill =
      sale.priceMode === 'pwyw'
        ? prefilledAmount(url.searchParams.get('amount'), {
            ...termsOf(sale),
            currency: sale.currency,
          })
        : undefined;
    return page('open', read, 200, {
      ...(prefill ? { values: { amount: prefill } } : {}),
      ...drawShip(NOTHING_PICKED),
    });
  }

  // The press: the buyer's name and email, and nothing else from the form.
  const form = await formOnce(service ? SERVICE_FORM_BYTES : undefined);
  if (!form) return { kind: 'refused', status: 400 };
  const claim = isClaim(sale);
  const claimed = `${url.origin}${path}?claimed=1`;
  // A bot filled the field no person sees (#343 decision 8): it reads as
  // done, and nothing is counted, kept or sent to Buildbase.
  if (claim && honeypotFilled(form)) return { kind: 'pay', location: claimed };
  const buyer = buyerOf(form);
  // A code typed while the page still had one is answered, not dropped.
  asksCode ||= takesCode && codeTyped(form.get(CODE_FIELD)) !== '';
  const pick = shipped
    ? readShipPick(form, read!.buy.ship!, url.searchParams.get(SEEN_PRICE))
    : NOTHING_PICKED;
  // Update (#400): the form again for what's picked now. Nothing is
  // checked, counted or sent to Buildbase's checkout.
  if (shipped && form.get('refresh') === '1')
    return (
      gone ??
      page('open', read, 200, {
        values: buyer.values,
        ...drawShip(pick),
      })
    );
  // Pay what you want: the buyer's own amount, checked against the card's
  // least and most, which buyState found current against Buildbase.
  const typed = form.get('amount');
  const amount = buyerAmount(form, sale);
  const amountBack =
    sale.priceMode === 'pwyw' && typeof typed === 'string'
      ? { amount: typed.slice(0, 20) }
      : {};
  // A tip's optional message (#361): only for a tip, checked here and
  // kept only once the checkout started.
  const tip = sale.typeKey === TIP_TYPE;
  const typedMessage = tip ? form.get(TIP_MESSAGE_FIELD) : null;
  const message = tip ? cleanTipMessage(typedMessage) : { message: null };
  const messageBack =
    tip && typeof typedMessage === 'string' && typedMessage.trim()
      ? { message: typedMessage.slice(0, 2000) }
      : {};
  // A call (#370): the time picked, and a group session's places.
  const slot = booking ? readSlot(form.get(SLOT_FIELD)) : null;
  if (booking && !slot) return pickAgain(null, 422);
  const places = call ? readPlaces(form.get('quantity'), call.seats) : 1;
  /** The form again with its time, for a press with something to put right. */
  const slotBack = (max = call?.seats ?? 1) =>
    booking && slot
      ? {
          call: booking.picked(
            { start: slot, remaining: max },
            places ?? undefined
          ),
        }
      : {};
  // Custom work (#395): the package and the answers, checked against what
  // the press confirmed. What a package costs is never read from the form.
  const asked = service ? readServiceForm(form, service, start) : null;
  const askedBack = asked ? { service: asked.values } : {};
  // A membership (#382): the plan, checked against what the press confirmed.
  const joined = membership
    ? readMembershipForm(form, membership, sale.currency)
    : null;
  const joinedBack = joined ? { membership: joined.values } : {};
  /** Everything typed, for a form drawn again. */
  const typedBack = {
    ...buyer.values,
    ...amountBack,
    ...messageBack,
    ...askedBack,
    ...joinedBack,
  };
  // Apply (#263): the form again with what the code does. Nothing else is
  // checked, counted or sent to Buildbase's checkout.
  if (asksCode && form.get(CODE_APPLY) === '1')
    return (
      gone ??
      page('open', read, 200, {
        values: typedBack,
        ...drawShip(pick),
        ...slotBack(),
      })
    );
  // A code on a form drawn before codes were switched off: the form again at
  // the whole price, before it's asked for on the payment page.
  if (
    !asksCode &&
    (form.get(CODE_SEEN) || codeTyped(form.get(CODE_FIELD)) !== '')
  )
    return (
      gone ??
      page('open', read, 200, {
        values: typedBack,
        ...drawShip(pick),
        ...slotBack(),
      })
    );
  if (
    buyer.invalid.name ||
    buyer.invalid.email ||
    places === null ||
    'invalid' in amount ||
    'invalid' in message ||
    (asked && 'invalid' in asked) ||
    (joined && 'invalid' in joined)
  )
    return (
      gone ??
      page('open', read, 422, {
        values: typedBack,
        invalid: {
          ...buyer.invalid,
          ...('invalid' in amount ? { amount: amount.invalid } : {}),
          ...('invalid' in message ? { message: true } : {}),
          ...(places === null ? { places: true } : {}),
          ...(asked && 'invalid' in asked ? { service: asked.invalid } : {}),
          ...(joined && 'invalid' in joined
            ? { membership: joined.invalid }
            : {}),
        },
        ...(shipped
          ? drawShip(pick, shipProblem(checkShipPress(shipFacts(), pick)))
          : {}),
        ...slotBack(),
      })
    );
  const kept = 'message' in message ? message.message : null;
  // The same checks for a shipped product (#400), again after the fresh
  // read below: a size may have sold out in between.
  const checkShip = (): { order: ShipOrder | null } | BuyAnswer => {
    if (!shipped) return { order: null };
    const checked = checkShipPress(shipFacts(), pick);
    if ('order' in checked) return checked;
    const again = page('open', read, 422, {
      values: buyer.values,
      ...drawShip(pick, checked),
    });
    // Only too few left: they may be this press's own.
    const held = checkShipPress(shipFacts(null, true), pick);
    if (!('order' in held)) return gone ?? again;
    gone ??= again;
    return held;
  };
  const checked = checkShip();
  if ('kind' in checked) return checked;
  let { order: ordered } = checked;
  // A form from before a deploy, or with a mark that isn't ours: drawn once
  // more as it was typed. Nothing is wrong with it, and nothing is counted.
  const mark = await readNonce(key.token, form.get(NONCE_FIELD));
  if (!mark)
    return (
      gone ??
      page('open', read, 200, {
        values: typedBack,
        ...drawShip(pick),
        ...slotBack(),
      })
    );
  // Emails from the seller (#279): asked only where the box shows.
  const news = !claim && buyerEmailsOn(env) && saidYesToNews(form);
  const remind = mayRemind && saidYesToReminder(form);

  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  if (
    env.BUY_LIMITER &&
    !(await env.BUY_LIMITER.limit({ key: `${siteId}:${ip}` })).success
  )
    return page('busy', read, 429);
  // Buildbase limits guest checkouts per buyer address (#350): started from
  // this Worker, every buyer would share one allowance, so the server route
  // takes the buyer's own address. Never the Worker's: with none, no start.
  if (!ip) {
    console.error('A checkout had no buyer address');
    return page('busy', read, 503);
  }
  // A free thing asked for again, or too soon after another press: the same
  // answer as the first time, and the receipt goes to that email again.
  // Where Buildbase can't send one, no email would come, so the page says why.
  const claimedAgain = async (status: number): Promise<BuyAnswer> =>
    (await sendReceiptAgain(key, buyer.values.email, read?.buy.sellerId))
      ? { kind: 'pay', location: claimed }
      : page('claimed-already', read, status);
  if (claim) {
    // A short limit per email and section (#343 decision 8), keyed by the
    // email's hash: the email itself is never kept (rule 5). Per section,
    // so two Free downloads on one page don't count against each other.
    if (
      env.CLAIM_LIMITER &&
      !(
        await env.CLAIM_LIMITER.limit({
          key: await claimEmailKey(`${siteId}:${blockId}`, buyer.values.email),
        })
      ).success
    )
      return claimedAgain(429);
    // Only now the fresh read: a claim is checked against the item as it
    // is, not as this isolate last read it.
    try {
      read = await readItem(env, key, sale, true);
    } catch (error) {
      console.error(
        'The claim page could not read its item',
        withoutQueries(String(error))
      );
      return page('busy', null, 503);
    }
    const now = buyState({ open, sale, section, item: read?.live ?? null });
    if (now !== 'open') return page(now, read);
    if (read!.buy.soldOut) gone ??= page('sold-out', read);
    if (!soldHere(read!.buy.buyerCountries, buyerCountry))
      return page('not-sold-here', read);
  }

  // A press to pay: the fresh read now (#361), so what the buyer pays is
  // checked against the item as Buildbase has it this moment, not a minute
  // ago. A claim had its own above.
  if (!claim) {
    try {
      read = await readItem(env, key, sale, true);
    } catch (error) {
      console.error(
        'The buy page could not read its item',
        withoutQueries(String(error))
      );
      return page('busy', null, 503);
    }
    const fresh = buyState({ open, sale, section, item: read?.live ?? null });
    if (fresh !== 'open') return page(fresh, read);
    if (shipped && allSoldOut(shipFacts())) gone = page('sold-out', read);
    const again = checkShip();
    if ('kind' in again) return again;
    ordered = again.order;
  }
  // One membership here for each person (#382), and one free trial: whoever
  // had theirs reads that they pay today before they go on.
  if (membership && joined) {
    const has = await membershipsOfEmail({
      key,
      workspaceId: read!.live.seller.id,
      email: buyer.values.email,
      ip,
    });
    if (!has) return page('busy', read, 503);
    if (has.member) return page('already-member', read, 409);
    const { noTrial, ...rest } = joined.values;
    const pays =
      memberExtrasOn(env) && has.hadTrial && membership.trialDays > 0;
    if (pays !== (noTrial === true))
      return page('open', read, 200, {
        values: {
          ...typedBack,
          membership: { ...rest, ...(pays ? { noTrial: true as const } : {}) },
        },
      });
  }
  // The picked package went between the form and the press (#395).
  if (asked && read!.buy.stock[asked.tier.variantId] === 0)
    gone = read!.buy.soldOut
      ? page('sold-out', read)
      : page('open', read, 409, {
          values: { ...buyer.values, ...askedBack },
          invalid: { service: { variant: true } },
        });
  // What is bought: the pinned price, or the package picked among those
  // the press confirmed.
  const bought = asked
    ? { ...asked.tier, amount: asked.tier.amount }
    : joined
      ? joined.plan
      : { ...sale, amount: amount.amount };

  // The times again too (#370), past what's kept. One that isn't free, or
  // has too little room, may be held by this same press, so Buildbase is
  // asked all the same: it answers with that hold, or refuses.
  if (booking && slot) {
    let free: FreeTime | null;
    try {
      free = await booking.find(slot, true);
    } catch (error) {
      console.error(
        'The buy page could not read its times',
        withoutQueries(String(error))
      );
      return page('busy', read, 503);
    }
    if (free && free.remaining < places)
      gone = page('open', read, 409, {
        values: buyer.values,
        invalid: { places: true },
        ...slotBack(free.remaining),
      });
  }

  // The discount code (#263), checked on what's bought now. One that can't
  // be used, or that takes less off than the page last said, draws the form
  // again; when nobody can say, Buildbase's checkout decides. It decides on
  // one that's used up too: its last use may be held by this same press.
  const typedCode = asksCode ? codeTyped(form.get(CODE_FIELD)) : '';
  const code = cleanCode(typedCode);
  /** The form again, with what its code does now. */
  const codeBack = (
    found: Awaited<ReturnType<typeof codeOn>>,
    status: number,
    changed = false
  ): BuyAnswer => {
    const again = page('open', read, status, {
      values: typedBack,
      ...drawShip(pick),
      ...slotBack(),
    });
    return {
      ...again,
      view: drawCode(again.view, code || typedCode, found, {
        ships: shipsAt,
        changed,
      }),
    };
  };
  if (typedCode) {
    const found = await codeOn(
      asking,
      key,
      code,
      asked
        ? tierLine(asked.tier, sale)
        : {
            itemId: sale.itemId,
            currency: sale.currency,
            variantId: ordered?.variantId ?? bought.variantId,
            priceId: ordered?.priceId ?? bought.priceId,
            amount: ordered?.amount ?? bought.amount,
            quantity: ordered?.quantity ?? places,
          }
    );
    if (found && found !== 'later') {
      const seen = form.get(CODE_SEEN);
      if ('refusal' in found) {
        if (found.refusal !== 'used-up') return gone ?? codeBack(found, 422);
      } else if (typeof seen === 'string' && seen && found.pay > Number(seen))
        return gone ?? codeBack(found, 200, true);
    }
  }

  // Only now, with everything else passed, the affiliate's click: a wrong
  // code, or no answer, sells without one. A free claim earns nothing.
  const referral = ref && !claim ? await referralFor(key, ref, ip) : null;

  // Kept before the way back is named, so a form too long to keep comes back
  // to the plain address. A call comes back to its times, and a free claim
  // has no payment page to come back from.
  const cookies =
    claim || booking ? [] : await keepForm(form, keptAt(url, site, blockId));

  const origin = originOf({
    snapshot,
    siteId,
    version,
    blockId,
    itemId: sale.itemId,
    typeKey: sale.typeKey,
    pressId: sale.pressId,
    policies,
  });
  // The receipt and every later email show the seller, and a reply reaches
  // them (#279).
  const mailFrom = mailFromSellerOn(env)
    ? orderMailFrom(read!.buy.sellerName || pageName, snapshot.legal)
    : null;
  const wanted: Record<string, unknown> = {
    variantId: ordered?.variantId ?? bought.variantId,
    priceId: ordered?.priceId ?? bought.priceId,
    quantity: ordered?.quantity ?? places,
    ...(slot ? { slotStart: slot } : {}),
    ...(joined?.values.noTrial ? { skipTrial: true } : {}),
    // In minor units: the price, or the buyer's own for pay what
    // you want. A free claim sends none: its price is free.
    // A shipped product's is one unit's price, as confirmed, and a
    // deposit is Buildbase's to take from the whole price.
    ...(claim ? {} : { amount: ordered?.amount ?? bought.amount }),
    // A call's pages keep the zone the buyer sees times in.
    successUrl: booking ? booking.href(orderHref) : orderHref,
    cancelUrl: `${url.origin}${
      booking ? booking.href(action) : cookies.length ? backTo(action) : action
    }`,
    name: buyer.values.name,
    email: buyer.values.email,
    // Where a shipped order goes, else where the buyer is.
    buyerCountry: ordered?.country ?? buyerCountry,
    buyerIp: ip,
    ...(buyerCountry ? { buyerIpCountry: buyerCountry } : {}),
    ...(referral ? { referral } : {}),
    ...(code ? { couponCode: fullCode(siteId, code) } : {}),
    ...(mailFrom ? { mailFrom } : {}),
    // The Buildbase that takes `metadata` is the one that takes this.
    ...(orderMetadataOn(env)
      ? {
          metadata: originMetadata(origin, news ? NEWS_WORDING_VERSION : null),
          mayDiffer: MAY_DIFFER,
        }
      : {}),
  };
  // Buildbase refuses a key it has seen with another body. So the key is
  // made from the whole body too, less what it was told may differ. Before it
  // can be told, a press from another network is a checkout of its own.
  const pressAfter = (paid: string | null) =>
    pressKey(mark, withoutCode(form), {
      blockId,
      itemId: sale.itemId,
      ...Object.fromEntries(
        Object.entries(wanted).filter(
          ([field]) => !orderMetadataOn(env) || !MAY_DIFFER.includes(field)
        )
      ),
      ...(paid ? { paid } : {}),
    });
  const ask = async (press: string) => {
    const answer = await fetch(
      `${key.server}/api/v1/server/commerce/guest/items/${encodeURIComponent(sale.itemId)}/checkout`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          accept: 'application/json',
          // The org key; its API role must create marketplace_orders.
          Authorization: `Bearer ${key.token}`,
          'Idempotency-Key': press,
        },
        body: JSON.stringify(wanted),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    const body = (await answer.json().catch(() => null)) as {
      url?: unknown;
      code?: unknown;
      path?: unknown;
      problems?: unknown;
      order?: { _id?: unknown } | null;
      token?: unknown;
    } | null;
    return { answer, body };
  };
  /** The checkout of a press; null while an earlier one is worked on. */
  const startPress = async (press: string) => {
    let started = await ask(press);
    // Pressed twice, and the first is still being worked on: its answer.
    for (
      let tries = 0;
      started.body?.code === 'IDEMPOTENCY_IN_PROGRESS';
      tries++
    ) {
      if (tries === IN_PROGRESS_TRIES) return null;
      await new Promise((done) => setTimeout(done, IN_PROGRESS_WAIT_MS));
      started = await ask(press);
    }
    return started;
  };
  let started: Awaited<ReturnType<typeof startPress>>;
  try {
    started = await startPress(await pressAfter(null));
    // This form's order, from an earlier press, and paid since: the buyer
    // wants another. Its key is made from the paid one, so however often
    // that is pressed, it's one more order.
    for (let tries = 0; started; tries++) {
      const paid = await paidSince(env, started, ip);
      if (!paid) break;
      started =
        tries < PAID_TRIES ? await startPress(await pressAfter(paid)) : null;
    }
    if (!started) return page('busy', read, 503);
  } catch (error) {
    console.error('A checkout did not start', withoutQueries(String(error)));
    return page('busy', read, 503);
  }
  const { answer, body } = started;
  if (!answer.ok) {
    const problems: CheckoutProblem[] = Array.isArray(body?.problems)
      ? (body.problems as CheckoutProblem[])
      : typeof body?.path === 'string'
        ? [{ path: body.path }]
        : [];
    const refusal = checkoutRefusal(
      answer.status,
      typeof body?.code === 'string' ? body.code : null,
      problems,
      claim
    );
    // Never the buyer's details: the status and Buildbase's code only.
    console.error(
      `A checkout was refused (${answer.status} ${String(body?.code ?? '')})`
    );
    // The code stopped working since it was checked, or this buyer has used
    // it, which only Buildbase knows.
    const codeRefused = code ? codeRefusedAt(problems) : null;
    if (codeRefused) {
      forgetCodes();
      return codeBack({ refusal: codeRefused }, 422);
    }
    // None left, as the reads above already said, and none of it this press's.
    if (gone && (refusal === 'slot-taken' || refusal === 'sold-out'))
      return gone;
    if (refusal === 'claimed-already') return claimedAgain(409);
    // Someone took it between our read and Buildbase's hold.
    if (refusal === 'slot-taken')
      return booking ? pickAgain(slot, 409) : page('not-on-sale', read, 409);
    if (refusal === 'email')
      return page('open', read, 422, {
        values: typedBack,
        invalid: { email: true },
        ...drawShip(pick),
        ...slotBack(),
      });
    // This size went first, or nothing ships it there (#400): the form
    // again, so the buyer can pick another.
    if (
      ordered &&
      (refusal === 'sold-out' ||
        refusal === 'no-shipping' ||
        refusal === 'not-sold-here')
    ) {
      const gone = refusal === 'sold-out' ? ordered.variantId : null;
      items.delete(sale.itemId);
      if (gone && allSoldOut(shipFacts(gone)))
        return page('sold-out', read, 409);
      return page('open', read, 409, {
        values: buyer.values,
        ...drawShip(
          pick,
          gone ? { note: 'sold-out' } : { noShipping: true },
          gone
        ),
      });
    }
    if (refusal === 'no-shipping') return page('not-taking-orders', read, 409);
    if (refusal === 'failed') return page('busy', read, 502);
    return page(refusal, read, answer.status === 429 ? 429 : 409);
  }
  // A free claim completes at once, with no payment page: on to the order.
  const done = body as {
    url?: unknown;
    order?: { _id?: unknown; seller?: { id?: unknown } | null };
    token?: unknown;
  };
  let seller: Promise<string | null> | undefined;
  const sellerId = () =>
    (seller ??= sellerOf(
      env,
      siteId,
      done.order?.seller?.id ?? read?.buy.sellerId
    ));
  // Where the order came from, the fan's message (#361) and the buyer's yes
  // to emails or a reminder (#279), kept only once the order exists and the buyer is on
  // their way to pay or to their order. None ever stops the sale when it
  // can't be kept: it's logged without the buyer's words.
  const keep = async () => {
    if (typeof done.order?._id !== 'string') return;
    await recordOrderOrigin(env, {
      orderId: done.order._id,
      sellerId: await sellerId(),
      origin,
    }).catch((error: unknown) =>
      console.error(
        `An order's origin was not kept (${error instanceof Error ? error.name : 'unknown'})`
      )
    );
    // A yes that can't be kept is a no: the buyer is simply never emailed.
    const yeses = [
      ...(news
        ? [
            {
              kind: NEWS_CONSENT,
              wordingVersion: NEWS_WORDING_VERSION,
              text: newsText(),
            },
          ]
        : []),
      ...(remind
        ? [
            {
              kind: REMINDER_CONSENT,
              wordingVersion: REMINDER_WORDING_VERSION,
              text: reminderText(),
            },
          ]
        : []),
    ];
    for (const yes of yeses)
      await recordBuyerConsent(env, {
        orderId: done.order._id,
        siteId,
        sellerId: await sellerId(),
        blockId,
        itemId: sale.itemId,
        ...yes,
      }).catch((error: unknown) =>
        console.error(
          `A buyer's yes to ${yes.kind} was not kept (${error instanceof Error ? error.name : 'unknown'})`
        )
      );
    if (!kept) return;
    await tipMessageStore(sellingDb(env))
      .save(siteId, done.order._id, kept, await sellerId())
      .catch((error: unknown) =>
        // The error's kind only: its text could carry what was bound.
        console.error(
          `A tip message was not kept (${error instanceof Error ? error.name : 'unknown'})`
        )
      );
  };
  if (
    done.url === null &&
    typeof done.order?._id === 'string' &&
    typeof done.token === 'string'
  ) {
    await noteFirstOrder(env.DB, siteId, new Date()).catch((error: unknown) =>
      console.error(
        `A page's first order was not noted (${error instanceof Error ? error.name : 'unknown'})`
      )
    );
    await keep();
    // The owner's choice (#343, OPEN 3.a): by email only, the receipt's
    // link is the one way to the order, and the token stays off screen.
    // Not a call's (#370): its time, and moving it, are on the order page.
    if (claim && !booking && claimDelivery(env, url) === 'email')
      return { kind: 'pay', location: claimed };
    const order = new URL(booking ? booking.href(orderHref) : orderHref);
    order.searchParams.set('order', done.order._id);
    order.searchParams.set('token', done.token);
    return { kind: 'pay', location: order.href };
  }
  // A claim that Buildbase answers with a payment page: the price became
  // paid since the read. "Get it free" never leads to paying.
  if (claim) {
    console.error('A free claim answered a checkout address');
    return page('not-on-sale', read, 409);
  }
  const location = allowedCheckout(
    body?.url,
    checkoutHosts(env.CHECKOUT_HOSTS)
  );
  if (!location) {
    console.error('A checkout answered an address it may not send buyers to');
    return page('not-taking-orders', read, 502);
  }
  await keep();
  // The buyer's yes to being charged until they cancel (#382). With no
  // record of it nobody may be charged again, so the checkout then ends
  // unpaid, by itself.
  if (membership && joined)
    try {
      await recordBuyerConsent(env, {
        orderId: typeof done.order?._id === 'string' ? done.order._id : '',
        siteId,
        sellerId: await sellerId(),
        blockId,
        itemId: sale.itemId,
        kind: RENEWS_CONSENT,
        wordingVersion: RENEWS_WORDING_VERSION,
        text: renewsText(membership, joined.values.noTrial),
      });
    } catch (error) {
      console.error(
        `A member's yes was not kept (${error instanceof Error ? error.name : 'unknown'})`
      );
      return page('busy', read, 503, { values: typedBack });
    }
  // The buyer's answers (#395), before they go on to pay: with nowhere else
  // to keep them, an order whose answers were lost is one the creator
  // couldn't do. The checkout then ends unpaid, by itself.
  // Their yes to the card being charged again is kept the same way: with no
  // record of it, the rest couldn't rightly be charged. So is their asking
  // for the work to start before their 14 days to cancel are over.
  if (asked) {
    try {
      await serviceOrderStore(sellingDb(env)).start({
        siteId,
        sellerId: await sellerId(),
        orderId: typeof done.order?._id === 'string' ? done.order._id : '',
        blockId,
        title: read!.buy.title || shows.title || pageName,
        package: asked.tier.name || null,
        deliveryDays: service!.days,
        orderToken: typeof done.token === 'string' ? done.token : '',
        answers: asked.answers,
      });
      if (asked.card)
        await recordBuyerConsent(env, {
          orderId: typeof done.order?._id === 'string' ? done.order._id : '',
          siteId,
          sellerId: await sellerId(),
          blockId,
          itemId: sale.itemId,
          kind: CARD_CONSENT,
          wordingVersion: CARD_WORDING_VERSION,
          text: cardText(service!),
        });
      if (start)
        await recordBuyerConsent(env, {
          orderId: typeof done.order?._id === 'string' ? done.order._id : '',
          siteId,
          sellerId: await sellerId(),
          blockId,
          itemId: sale.itemId,
          kind: START_CONSENT,
          wordingVersion: START_WORDING_VERSION,
          text: startText(),
        });
    } catch (error) {
      // The error's kind only: its text could carry what was bound.
      console.error(
        `A service order's answers or consents were not kept (${error instanceof Error ? error.name : 'unknown'})`
      );
      return page('busy', read, 503, {
        values: { ...buyer.values, ...askedBack },
      });
    }
  }
  return { kind: 'pay', location, cookies };
}

/**
 * The id of the order an earlier press made, when it's paid by now; null for
 * a checkout started just now, one still to be paid, and one with no payment
 * page. Null too when Buildbase can't say: the buyer goes on to the page they
 * had, and nothing new is started.
 */
async function paidSince(
  env: BuyEnv,
  {
    answer,
    body,
  }: {
    answer: Response;
    body: {
      url?: unknown;
      order?: { _id?: unknown } | null;
      token?: unknown;
    } | null;
  },
  ip: string
): Promise<string | null> {
  const orderId = body?.order?._id;
  if (
    answer.headers.get('Idempotent-Replayed') !== 'true' ||
    typeof body?.url !== 'string' ||
    typeof orderId !== 'string' ||
    typeof body.token !== 'string'
  )
    return null;
  const { readOrder } = await import('./order.ts');
  const order = await readOrder(env, { orderId, token: body.token }, ip);
  return order &&
    order !== 'busy' &&
    order.standing !== 'confirming' &&
    order.standing !== 'not-completed'
    ? orderId
    : null;
}

/**
 * Asks Buildbase to send the receipts of one email's last day of orders from
 * one seller again, to that email and no other. False only when this
 * Buildbase, or the org key's role, can't do it.
 */
async function sendReceiptAgain(
  key: OrgKey,
  email: string,
  sellerId: string | null | undefined
): Promise<boolean> {
  if (!sellerId) return false;
  try {
    const answer = await fetch(
      `${key.server}/api/v1/server/commerce/buyers/resend-receipts`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          accept: 'application/json',
          Authorization: `Bearer ${key.token}`,
        },
        body: JSON.stringify({ email, sellerId, withinHours: 24 }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    await answer.body?.cancel();
    if (answer.ok) return true;
    console.error(`A receipt was not sent again (${answer.status})`);
    return answer.status === 429 || answer.status >= 500;
  } catch (error) {
    console.error(
      'A receipt was not sent again',
      withoutQueries(String(error))
    );
    return true;
  }
}

/** A service's package as a code is checked on it; none on a deposit. */
const tierLine = (
  tier: NonNullable<ReturnType<typeof tierOf>>,
  { itemId, currency }: { itemId: string; currency: string }
): CodeLine | 'deposit' =>
  tier.depositBps === null
    ? {
        itemId,
        currency,
        variantId: tier.variantId,
        priceId: tier.priceId,
        amount: tier.amount,
        quantity: 1,
      }
    : 'deposit';

/** What a checked press says to draw again; nothing when it was fine. */
const shipProblem = (checked: ReturnType<typeof checkShipPress>) =>
  'order' in checked ? {} : checked;

/**
 * A call's part of the buy page (#370): the free times to pick from, and
 * the time picked, in the buyer's zone; the order page's move uses it too
 * (#371). `read` gives the free times of the
 * 31 days from a moment's day.
 */
export function callPages({
  call,
  minutes,
  zone,
  action,
  read,
}: {
  call: CallTimes;
  /** One booking, as the sale confirmed it. */
  minutes: number;
  zone: string;
  action: string;
  read: (at: number, fresh?: boolean) => Promise<FreeTime[]>;
}) {
  const shared = {
    zone,
    creatorZone: call.timeZone,
    minutes,
    cancel: call.cancel,
    move: call.move,
  };
  const group = call.seats > 1;
  return {
    /** A page of this site that keeps the zone. */
    href: (path: string) => timesHref(path, { tz: zone }),
    /** A start among the free times now, or null. */
    async find(start: string, fresh = false): Promise<FreeTime | null> {
      const at = Date.parse(start);
      const now = Date.now();
      // Never asked for, so no address can make a read of any date.
      if (at <= now || at > now + (call.daysAhead + 1) * 86_400_000)
        return null;
      const free = await read(at, fresh);
      return free.find((one) => one.start === start) ?? null;
    },
    /** The form for a picked time. */
    picked(
      slot: { start: string; end?: string; remaining: number },
      places?: number
    ): CallView {
      const day = dateIn(Date.parse(slot.start), zone);
      return {
        ...shared,
        booking: {
          start: slot.start,
          end:
            slot.end ??
            new Date(Date.parse(slot.start) + minutes * 60_000).toISOString(),
          changeHref: timesHref(action, {
            tz: zone,
            from: pageOf(day, zone, Date.now()),
            day,
          }),
        },
        ...(group ? { places: { max: slot.remaining, value: places } } : {}),
      };
    },
    /**
     * The free times to pick from, or null when the call has none on any
     * date looked at: from today, up to two reads (62 days).
     */
    async pick({
      slot = null,
      taken = false,
      from = null,
      day = null,
    }: {
      /** The time that isn't free: its day opens. */
      slot?: string | null;
      taken?: boolean;
      from?: string | null;
      day?: string | null;
    }): Promise<CallView | null> {
      const now = Date.now();
      const near =
        slot && Date.parse(slot) > now ? dateIn(Date.parse(slot), zone) : null;
      let range = timesRange(
        near ? (pageOf(near, zone, now) ?? null) : from,
        zone,
        now,
        call.daysAhead
      );
      let free = await read(range.start, taken);
      const shown = () =>
        free.filter((one) => {
          const at = Date.parse(one.start);
          return at >= range.start && at < range.end;
        });
      if (range.first && !shown().length) {
        // Nothing these two weeks: open on the first date with a time.
        if (!free.length && call.daysAhead >= DAYS_READ_MAX)
          free = await read(range.start + DAYS_READ_MAX * 86_400_000, taken);
        if (!free.length) return null;
        range = timesRange(
          dateIn(Date.parse(free[0].start), zone),
          zone,
          now,
          call.daysAhead
        );
      }
      return {
        ...shared,
        ...(group ? { places: { max: call.seats } } : {}),
        pick: {
          slots: shown(),
          from: range.from,
          ...((near ?? day) ? { day: (near ?? day)! } : {}),
          ...timesAround(range.from, zone, now, call.daysAhead),
          ...(taken ? { taken: true as const } : {}),
        },
      };
    },
  };
}

/** How a claim is delivered here: the owner's setting, or a local test's. */
function claimDelivery(env: BuyEnv, url: URL): FreeClaimDelivery {
  const test = env.TEST_CLAIM_DELIVERY;
  return url.hostname === 'localhost' &&
    (test === 'email' || test === 'right-away')
    ? test
    : FREE_CLAIM_DELIVERY;
}

/**
 * Whether this Worker is set up to take orders, for the check after each
 * deploy: only yes or no for each setting, never a value. A missing
 * setting makes every buy page say it isn't taking orders (#772), which
 * no visitor would report.
 */
export async function sellingHealth(env: BuyEnv) {
  const selling = env.SELLING === 'on';
  const checkoutHostsSet = checkoutHosts(env.CHECKOUT_HOSTS).length > 0;
  const buildbaseKey = orgOf(env) !== null;
  // The per-email limit a free claim counts first (#365): a binding in
  // wrangler.jsonc, so only a deploy without it reports false.
  const claimLimiter = Boolean(env.CLAIM_LIMITER);
  let killSwitch: boolean | null = null;
  try {
    killSwitch = await readKillSwitch(env.DB);
  } catch {
    killSwitch = null;
  }
  return {
    selling,
    checkoutHosts: checkoutHostsSet,
    buildbaseKey,
    claimLimiter,
    /** On or off on purpose; null when the database couldn't say. */
    killSwitch,
    /** Built in and every setting it needs is there. */
    ready: selling && checkoutHostsSet && buildbaseKey,
  };
}

/**
 * The /buy page's form-action: its own address and the checkout hosts it
 * sends buyers on to (a form's redirect is held to it too), and `orders`,
 * where the page's order page is when that's another address.
 */
export function buyFormAction(setting: string | undefined, orders?: string) {
  const hosts = checkoutHosts(setting).map((host) =>
    host === 'localhost' ? 'http://localhost:*' : `https://${host}`
  );
  return ["'self'", ...(orders ? [orders] : []), ...hosts].join(' ');
}
