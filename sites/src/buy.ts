// /buy/<section id> on a creator's page (#190): the checkout summary, and
// the press that starts Buildbase's guest checkout and sends the buyer on
// to pay. Decided each time it opens and never kept, because the live page
// is cached and never repaints (levuche-selling rule 11). Only a section
// published with a Put on sale press sells, at the price that press
// confirmed: anything that differs reads as not on sale, and no checkout
// starts. The buyer's name and email go to Buildbase and nowhere else:
// never kept here, never logged. The checkout starts on Buildbase's server
// route with the org key and the buyer's own address (#350), so its guest
// limits count each buyer, not this Worker. A tip (#361) may carry the
// fan's optional private message: kept in tip_messages by order id only
// once Buildbase started the checkout, never with their name or email. The
// buyer's tick for the seller's emails (#279) is kept the same way, in
// buyer_consents.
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
import type { D1Database } from '@cloudflare/workers-types';
import type { SiteSnapshot } from '../../src/lib/db.ts';
import { hasCheckoutPolicies } from '../../src/lib/legal.ts';
import type { ShownPolicy } from '../../src/lib/policy-pins.ts';
import type { SaleCard } from '../../src/lib/selling/current.ts';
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
  FREE_CLAIM_DELIVERY,
  type FreeClaimDelivery,
} from '../../src/lib/selling/decisions.ts';
import {
  buyerAllowed,
  buyerCountryOf,
} from '../../src/lib/selling/buyer-countries.ts';
import {
  buyAmount,
  type PriceTerms,
  priceWords,
  termsOf,
} from '../../src/lib/selling/price-terms.ts';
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
  isShipped,
  readRates,
  readTypeShipping,
  SHIPPED_TYPE,
  type Shipping,
} from '../../src/lib/selling/shipped.ts';
import {
  buyerEmailsOn,
  NEWS_CONSENT,
  NEWS_WORDING_VERSION,
  saidYesToNews,
} from '../../src/lib/selling/buyer-news.ts';
import { recordBuyerConsent } from '../../src/lib/selling/records.ts';
import { readKillSwitch, sellingOpen } from '../../src/lib/selling/switches.ts';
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
import { shareText } from '../../src/lib/sharing.ts';
import { countryName } from '../../src/lib/stats-words.ts';
import type { RateLimit } from './forms.ts';
import type { Located } from './locate.ts';
import { withoutQueries } from './log.ts';

export interface BuyEnv {
  DB: D1Database;
  /** "on" where selling is built in (the first of its three switches). */
  SELLING?: string;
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
  /** How long an item read is kept, in seconds: 60 unless set; 0 in tests. */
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
}

const DEFAULT_SERVER = 'https://api.console.buildbase.app';
const TIMEOUT_MS = 8000;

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
  values?: { name?: string; email?: string; amount?: string; message?: string };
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
  };
  /** The section sells a tip (#361): "Your tip" and the message box. */
  tip?: boolean;
  /** Something shipped (#400): its options, how many, country and shipping. */
  ship?: ShipView;
  /** The box for the seller's emails (#279); never on a free claim. */
  news?: boolean;
}

/** What serve.ts answers with. */
export type BuyAnswer =
  /** No such section was published: the site's own "no page". */
  | { kind: 'missing' }
  /** Refused before anything was read: a status and nothing drawn. */
  | { kind: 'refused'; status: number }
  /** The buy page, drawn for this buyer alone. */
  | { kind: 'page'; status: number; view: BuyView }
  /** On to pay. */
  | { kind: 'pay'; location: string };

/** The sale cards a version was published with, by section id. */
export async function versionSales(
  db: D1Database,
  siteId: string,
  version: number
): Promise<Map<string, SaleCard>> {
  const { results } = await db
    .prepare(
      `SELECT c.block_id AS blockId, c.item_id AS itemId,
       c.variant_id AS variantId, c.price_id AS priceId, c.amount,
       c.currency, c.type_key AS typeKey, c.price_mode AS priceMode,
       c.minimum, c.suggested, c.maximum, c.choices
       FROM version_sales p
       JOIN sale_confirmations c ON c.id = p.confirmation_id
       WHERE p.site_id = ?1 AND p.version = ?2`
    )
    .bind(siteId, version)
    .all<SaleCard & { blockId: string }>();
  return new Map(results.map(({ blockId, ...card }) => [blockId, card]));
}

/** The page's own switch (sites.selling_allowed): staff haven't turned it off. */
async function sellingAllowed(db: D1Database, siteId: string) {
  const row = await db
    .prepare('SELECT selling_allowed AS allowed FROM sites WHERE id = ?1')
    .bind(siteId)
    .first<{ allowed: 0 | 1 }>();
  return row?.allowed === 1;
}

/**
 * The org key's parts, or null when it isn't set, or when no checkout host
 * is: then a press could start an order the buyer is never sent to pay.
 */
function orgKey(env: BuyEnv) {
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

/** A session for the org key, kept until shortly before it ends. */
let session: { id: string; until: number; token: string } | null = null;

async function sessionFor(key: NonNullable<ReturnType<typeof orgKey>>) {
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

/** Forgets what this isolate keeps: for tests. */
export function forgetBuyReads() {
  session = null;
  items.clear();
  shippings.clear();
}

/** How long a read is kept, in milliseconds. */
function keepFor(env: BuyEnv) {
  const seconds = Number(env.BUY_ITEM_CACHE_SECONDS ?? 60);
  return Number.isFinite(seconds) ? Math.max(0, seconds) * 1000 : 60000;
}

/** A read with the key's session; one that ended early is made again once. */
async function withSession(
  key: NonNullable<ReturnType<typeof orgKey>>,
  path: string,
  retry = true
): Promise<Response> {
  const answer = await fetch(`${key.server}${path}`, {
    headers: {
      'x-session-id': await sessionFor(key),
      accept: 'application/json',
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (answer.status !== 401 || !retry) return answer;
  session = null;
  return withSession(key, path, false);
}

/**
 * Where and how a seller ships (#400): the countries the item type allows
 * and the seller's own rates, which the server route answers for the org
 * key (its API role reads marketplace_items). Null when the type is gone
 * or ships somewhere Levuche's pages don't sell to (readTypeShipping).
 */
async function readShipping(
  env: BuyEnv,
  key: NonNullable<ReturnType<typeof orgKey>>,
  sellerId: string
): Promise<Shipping | null> {
  const keep = keepFor(env);
  const kept = shippings.get(sellerId);
  if (keep && kept && kept.until > Date.now()) return kept.read;
  const [type, rates] = await Promise.all([
    withSession(key, `/api/v1/public/item-types/${SHIPPED_TYPE}`),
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
async function readItem(
  env: BuyEnv,
  key: NonNullable<ReturnType<typeof orgKey>>,
  sale: SaleCard,
  /** A press reads the item afresh (#361, #365), once its form and limits pass. */
  fresh = false
) {
  const keep = keepFor(env);
  const kept = items.get(sale.itemId);
  if (!fresh && keep && kept && kept.until > Date.now()) return kept.read;
  const answer = await withSession(
    key,
    `/api/v1/public/items/${encodeURIComponent(sale.itemId)}`
  );
  let read: { live: LiveItem; buy: BuyItem } | null = null;
  if (answer.ok) read = readBuyItem(await answer.json(), sale.variantId);
  else if (answer.status !== 404)
    throw new Error(`Buildbase item (${answer.status})`);
  if (keep) items.set(sale.itemId, { until: Date.now() + keep, read });
  return read;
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
function fromThisSite(request: Request, url: URL) {
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') return false;
  const origin = request.headers.get('Origin');
  return origin === url.origin;
}

const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data'];

/** The buyer's form, or null when it isn't one or is too big. */
async function readForm(request: Request): Promise<FormData | null> {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim();
  if (!type || !FORM_TYPES.includes(type.toLowerCase())) return null;
  const length = Number(request.headers.get('Content-Length') ?? 0);
  // A tip's message (#361) takes up to 300 characters, each up to 4 bytes
  // and more once form-encoded: room for it beside the name and email.
  if (length > 8192) return null;
  try {
    return await request.formData();
  } catch {
    return null;
  }
}

/** The answer to GET or POST /buy/<section id> on a live site. */
export async function serveBuy({
  request,
  url,
  env,
  site,
  siteId,
  version,
  snapshot,
  policies,
  blockId,
}: {
  request: Request;
  url: URL;
  env: BuyEnv;
  site: Located;
  siteId: string;
  version: number;
  snapshot: SiteSnapshot;
  /** The written policies this page version shows (#10). */
  policies: readonly ShownPolicy[];
  blockId: string;
}): Promise<BuyAnswer> {
  const post = request.method === 'POST';
  if (post && !fromThisSite(request, url))
    return { kind: 'refused', status: 403 };

  // Only a section in the live version: one in the draft is never for sale.
  const section = publishedSellingBlock(snapshot.pages, blockId);
  if (!section) return { kind: 'missing' };
  const [sales, allowed, killSwitchOn] = await Promise.all([
    versionSales(env.DB, siteId, version),
    sellingAllowed(env.DB, siteId),
    readKillSwitch(env.DB),
  ]);
  const sale = sales.get(blockId) ?? null;
  const shows = sectionShows(section.props);
  const action = buyPath(site.base, blockId);
  // The order page (#191), on the address the buyer is on: the same as the
  // site's base, but for the local and test servers' plain http.
  const orderPath = `${action.slice(0, -`/buy/${blockId}`.length)}/order`;
  const home = snapshot.pages.find((one) => one.path === '');
  // The page's name, as its tab and share card have it: the seller's name
  // when Buildbase's item has none, and the product's when the section
  // has no title.
  const pageName = home ? shareText(home, site.handle).title : site.handle;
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
      ...extra,
    };
    const priced = {
      ...built,
      priceLine: priceWords(built.price, BUYER_SELLING_WORDS.price),
    };
    const amount = buyAmount(built.price, built.values?.amount);
    return amount ? { ...priced, amount } : priced;
  };
  const page = (
    state: BuyView['state'],
    read: { live: LiveItem; buy: BuyItem } | null,
    status = 200,
    extra: Partial<BuyView> = {}
  ): BuyAnswer => ({
    kind: 'page',
    status,
    view: view(state, read, extra),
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
  if (read!.buy.soldOut) return page('sold-out', read);
  // Where the buyer is: Levuche's own list first (no EU or UK buyers at
  // launch, and none whose country isn't known), then the item's own.
  const buyerCountry = buyerCountryOf(
    url.hostname === 'localhost' && env.TEST_BUYER_COUNTRY
      ? env.TEST_BUYER_COUNTRY
      : (request as { cf?: { country?: unknown } }).cf?.country
  );
  if (
    !buyerAllowed(buyerCountry) ||
    !soldHere(read!.buy.buyerCountries, buyerCountry)
  )
    return page('not-sold-here', read);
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
  const shipFacts = (gone: string | null = null): ShipFacts => ({
    live: read!.live,
    ship: read!.buy.ship!,
    sale,
    shipping: shipping!,
    buyerCountries: read!.buy.buyerCountries,
    here: buyerCountry,
    gone,
  });
  if (shipped) {
    if (!shipping || !canShip(shipFacts()))
      return page('not-taking-orders', read);
    if (allSoldOut(shipFacts())) return page('sold-out', read);
  }
  const drawShip = (
    pick: ShipPick,
    problem: Parameters<typeof shipView>[4] = {},
    gone: string | null = null
  ) =>
    shipped
      ? {
          ship: shipView(
            shipFacts(gone),
            pick,
            BUYER_SELLING_WORDS.checkout.ship,
            countryName,
            problem
          ),
        }
      : {};
  // A preset's link (`?amount=`, #361) only fills the box in: the press
  // posts what the box holds, and that is checked again below.
  if (!post) {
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
  const form = await readForm(request);
  if (!form) return { kind: 'refused', status: 400 };
  const claim = isClaim(sale);
  const claimed = `${url.origin}${action}?claimed=1`;
  // A bot filled the field no person sees (#343 decision 8): it reads as
  // done, and nothing is counted, kept or sent to Buildbase.
  if (claim && honeypotFilled(form)) return { kind: 'pay', location: claimed };
  const buyer = buyerOf(form);
  const pick = shipped
    ? readShipPick(form, read!.buy.ship!, url.searchParams.get(SEEN_PRICE))
    : NOTHING_PICKED;
  // Update (#400): the form again for what's picked now. Nothing is
  // checked, counted or sent to Buildbase's checkout.
  if (shipped && form.get('refresh') === '1')
    return page('open', read, 200, {
      values: buyer.values,
      ...drawShip(pick),
    });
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
  if (
    buyer.invalid.name ||
    buyer.invalid.email ||
    'invalid' in amount ||
    'invalid' in message
  )
    return page('open', read, 422, {
      values: { ...buyer.values, ...amountBack, ...messageBack },
      invalid: {
        ...buyer.invalid,
        ...('invalid' in amount ? { amount: amount.invalid } : {}),
        ...('invalid' in message ? { message: true } : {}),
      },
      ...(shipped
        ? drawShip(pick, shipProblem(checkShipPress(shipFacts(), pick)))
        : {}),
    });
  const kept = 'message' in message ? message.message : null;
  // The same checks for a shipped product (#400), again after the fresh
  // read below: a size may have sold out in between.
  const checkShip = (): { order: ShipOrder | null } | BuyAnswer => {
    if (!shipped) return { order: null };
    const checked = checkShipPress(shipFacts(), pick);
    return 'order' in checked
      ? checked
      : page('open', read, 422, {
          values: buyer.values,
          ...drawShip(pick, checked),
        });
  };
  const checked = checkShip();
  if ('kind' in checked) return checked;
  let { order: ordered } = checked;
  // Emails from the seller (#279): asked only where the box shows.
  const news = !claim && buyerEmailsOn(env) && saidYesToNews(form);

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
      return page('claimed-already', read, 429);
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
    if (read!.buy.soldOut) return page('sold-out', read);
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
    if (shipped && allSoldOut(shipFacts())) return page('sold-out', read);
    const again = checkShip();
    if ('kind' in again) return again;
    ordered = again.order;
  }

  let answer: Response;
  try {
    answer = await fetch(
      `${key.server}/api/v1/server/commerce/guest/items/${encodeURIComponent(sale.itemId)}/checkout`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          accept: 'application/json',
          // The org key; its API role must create marketplace_orders.
          Authorization: `Bearer ${key.token}`,
        },
        body: JSON.stringify({
          variantId: ordered?.variantId ?? sale.variantId,
          priceId: ordered?.priceId ?? sale.priceId,
          quantity: ordered?.quantity ?? 1,
          // In minor units: the price, or the buyer's own for pay what
          // you want. A free claim sends none: its price is free.
          // A shipped product's is one unit's price, as confirmed.
          ...(claim ? {} : { amount: ordered?.amount ?? amount.amount }),
          successUrl: `${url.origin}${orderPath}`,
          cancelUrl: `${url.origin}${action}`,
          name: buyer.values.name,
          email: buyer.values.email,
          // Where a shipped order goes, else where the buyer is.
          buyerCountry: ordered?.country ?? buyerCountry,
          buyerIp: ip,
          ...(buyerCountry ? { buyerIpCountry: buyerCountry } : {}),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
  } catch (error) {
    console.error('A checkout did not start', withoutQueries(String(error)));
    return page('busy', read, 503);
  }
  const body = (await answer.json().catch(() => null)) as {
    url?: unknown;
    code?: unknown;
    path?: unknown;
    problems?: unknown;
  } | null;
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
    if (refusal === 'email')
      return page('open', read, 422, {
        values: { ...buyer.values, ...amountBack, ...messageBack },
        invalid: { email: true },
        ...drawShip(pick),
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
    order?: { _id?: unknown };
    token?: unknown;
  };
  // The fan's message (#361) and the buyer's yes to emails (#279), kept
  // only once the order exists and the buyer is on their way to pay or to
  // their order. Neither ever stops the sale when it can't be kept: it's
  // logged without the buyer's words.
  const keep = async () => {
    if (typeof done.order?._id !== 'string') return;
    // A yes that can't be kept is a no: the buyer is simply never emailed.
    if (news)
      await recordBuyerConsent(env.DB, {
        orderId: done.order._id,
        siteId,
        blockId,
        itemId: sale.itemId,
        kind: NEWS_CONSENT,
        wordingVersion: NEWS_WORDING_VERSION,
      }).catch((error: unknown) =>
        console.error(
          `A buyer's yes to emails was not kept (${error instanceof Error ? error.name : 'unknown'})`
        )
      );
    if (!kept) return;
    await tipMessageStore(env.DB)
      .save(siteId, done.order._id, kept)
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
    // The owner's choice (#343, OPEN 3.a): by email only, the receipt's
    // link is the one way to the order, and the token stays off screen.
    if (claim && claimDelivery(env, url) === 'email')
      return { kind: 'pay', location: claimed };
    const order = new URL(`${url.origin}${orderPath}`);
    order.searchParams.set('order', done.order._id);
    order.searchParams.set('token', done.token);
    await keep();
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
  return { kind: 'pay', location };
}

/** What a checked press says to draw again; nothing when it was fine. */
const shipProblem = (checked: ReturnType<typeof checkShipPress>) =>
  'order' in checked ? {} : checked;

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
 * sends buyers on to (a form's redirect is held to it too).
 */
export function buyFormAction(setting: string | undefined) {
  const hosts = checkoutHosts(setting).map((host) =>
    host === 'localhost' ? 'http://localhost:*' : `https://${host}`
  );
  return ["'self'", ...hosts].join(' ');
}
