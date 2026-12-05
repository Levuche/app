// The checkout summary at /buy/<blockId> on a creator's page (#190,
// levuche-selling rules 4, 9 to 11). A live page runs no script and posts
// no form, so a buyer's press is a plain link here. GET shows the product,
// its price as it will be charged, who sells it and their policies, or why
// it can't be bought now. POST is the one form a creator site takes: it
// checks Origin and our own per-address limit before anything else, reads
// the seller, the item and its price again, ignores any price or item in
// the body, records the buyer's EU consent when it was ticked, starts
// Buildbase's guest checkout and sends the buyer on with a 303, only ever
// to a checkout address the deploy allows.
//
// Live pages are cached and never repaint, so this decides every state
// itself, every time: sold-out, not-on-sale, not-taking-orders and busy.
// Only POST calls Buildbase's checkout; GET reads the item (kept at most
// 60 seconds) and nothing else from Buildbase. No React here: the summary
// is drawn by the Renderer (render.tsx, buy-view.tsx).
import type { D1Database } from '@cloudflare/workers-types';
import type { SiteSnapshot } from '../../src/lib/db.ts';
import { readLegal } from '../../src/lib/legal.ts';
import { pinnedPolicies, type ShownPolicy } from '../../src/lib/policy-pins.ts';
import { recordBuyerConsent } from '../../src/lib/selling/records.ts';
import { shareText } from '../../src/lib/sharing.ts';
import { readKillSwitch, sellingOpen } from '../../src/lib/selling/switches.ts';
import type { Located } from './locate.ts';

/** Why a buy can't go ahead now; the words are BUYER_SELLING_WORDS.buyState. */
export type BuyState =
  'sold-out' | 'not-on-sale' | 'not-taking-orders' | 'busy';

/** The HTTP status each state answers with. */
export const BUY_STATUS: Record<BuyState | 'open' | 'invalid', number> = {
  open: 200,
  invalid: 422,
  'sold-out': 409,
  'not-on-sale': 409,
  'not-taking-orders': 503,
  busy: 429,
};

/**
 * The deploy's settings /buy needs. Checkout starts only when all of them
 * are set; otherwise every /buy says not-taking-orders (fail closed).
 */
export interface BuyEnv {
  /** "on" where selling is built in (src/lib/selling/switches.ts). */
  SELLING?: string;
  /** Buildbase's API; Buildbase's own when unset. */
  BUILDBASE_SERVER_URL?: string;
  /** The Buildbase organization, a public id (a GitHub variable). */
  BUILDBASE_ORG_ID?: string;
  /** The dev environment's key; unset in production. */
  BUILDBASE_ENVIRONMENT?: string;
  /**
   * The org API key (`<orgId>:<secret>`), a Worker secret: read items as a
   * session from it, and read the seller (an admin key, as for Pause
   * seller).
   */
  BUILDBASE_API_TOKEN?: string;
  /**
   * The checkout pages a buyer may be sent to, as origins separated by
   * commas (`https://checkout.example`). Taken from a recorded guest
   * checkout's answer in the deploy's environment, never guessed: unset,
   * nothing is ever started.
   */
  BUY_CHECKOUT_ORIGINS?: string;
  /** How long an item read is kept, 0 to 60 seconds (60 when unset). */
  BUY_ITEM_SECONDS?: string;
  /** "on" shows the EU digital-content box (after the pilot). */
  BUY_EU_WAIVER?: string;
  /**
   * Our own limit on checkout starts per address and page (wrangler.jsonc
   * "ratelimits"), counted before any call to Buildbase.
   */
  BUY_LIMITER?: {
    limit(options: { key: string }): Promise<{ success: boolean }>;
  };
}

/** The wording version of the EU box (BUYER_SELLING_WORDS.checkout.waiver). */
export const WAIVER_WORDING_VERSION = '1';

const DEFAULT_SERVER = 'https://api.console.buildbase.app';
const TIMEOUT_MS = 5000;
const ITEM_SECONDS = 60;
const MAX_BODY = 4096;

/** The block id at `buy/<id>`, or null for any other path. */
export function buyBlockId(path: string): string | null {
  const [, id] = /^buy\/([a-z0-9][a-z0-9-]{0,99})$/.exec(path) ?? [];
  return id ?? null;
}

/** The checkout origins the deploy allows, each a bare https origin (http for localhost). */
export function checkoutOrigins(env: BuyEnv): string[] {
  return (env.BUY_CHECKOUT_ORIGINS ?? '')
    .split(',')
    .map((one) => one.trim())
    .flatMap((one) => {
      try {
        const url = new URL(one);
        const local =
          url.hostname === 'localhost' || url.hostname === '127.0.0.1';
        if (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
          return [];
        return url.origin === one.replace(/\/+$/, '') ? [url.origin] : [];
      } catch {
        return [];
      }
    });
}

/** Whether `href` is on an allowed checkout origin. */
export function allowedCheckout(href: unknown, origins: readonly string[]) {
  if (typeof href !== 'string') return false;
  try {
    return origins.includes(new URL(href).origin);
  } catch {
    return false;
  }
}

/**
 * The Content Security Policy of a /buy answer: the live pages' policy,
 * with the form allowed to post here and be sent on to the checkout. Never
 * a script. `upgrade-insecure-requests` is left out only on plain http,
 * which is local dev (levuche.page is on the HSTS preload list).
 */
export function buyPolicy(origins: readonly string[], secure: boolean) {
  return [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    'img-src https: data:',
    'media-src https:',
    "base-uri 'none'",
    `form-action ${["'self'", ...origins].join(' ')}`,
    "frame-ancestors 'none'",
    ...(secure ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

/**
 * Where Buildbase sends the buyer back: the seam for the order page (#191),
 * which replaces successUrl's path; cancelling comes back to this summary.
 * `root` is the site's own address on this request.
 */
export function buyReturnUrls(root: string, blockId: string) {
  return {
    successUrl: `${root}/order`,
    cancelUrl: `${root}/buy/${blockId}`,
  };
}

/** An item as /buy needs it, from Buildbase's items.get. */
export interface BuyItem {
  id: string;
  title: string;
  typeKey: string;
  seller: { type: string; id: string; displayName: string };
  refundPolicy: string | null;
  variants: {
    id: string;
    /** Units left; null when stock isn't counted. */
    available: number | null;
    prices: { id: string; currency: string; amount: number | null }[];
  }[];
}

/** What a Put on sale press showed, pinned by the live version. */
export interface PinnedSale {
  itemId: string;
  variantId: string;
  priceId: string;
  amount: number;
  currency: string;
  typeKey: string;
}

/** Buildbase couldn't answer; `state` says what the buyer is told. */
export class BuyUnreadable extends Error {
  readonly state: BuyState | 'error';
  constructor(what: string, state: BuyState | 'error') {
    super(`Buildbase did not answer ${what}`);
    this.name = 'BuyUnreadable';
    this.state = state;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** An item from items.get, trimmed; null when it can't be bought at all. */
export function readBuyItem(body: unknown): BuyItem | null {
  if (!isRecord(body) || typeof body._id !== 'string')
    throw new BuyUnreadable('an item', 'error');
  if (body.status !== 'published' && body.status !== 'unlisted') return null;
  const seller = isRecord(body.seller) ? body.seller : {};
  const subject = isRecord(seller.subject) ? seller.subject : {};
  const variants = Array.isArray(body.variants) ? body.variants : [];
  return {
    id: body._id,
    title: typeof body.title === 'string' ? body.title : '',
    typeKey: typeof body.typeKey === 'string' ? body.typeKey : '',
    seller: {
      type: String(subject.type ?? ''),
      id: String(subject.id ?? ''),
      displayName:
        typeof seller.displayName === 'string' ? seller.displayName : '',
    },
    refundPolicy:
      typeof body.refundPolicy === 'string' && body.refundPolicy.trim()
        ? body.refundPolicy
        : null,
    variants: variants.filter(isRecord).map((variant) => {
      const stock = isRecord(variant.stock) ? variant.stock : {};
      return {
        id: String(variant.id ?? ''),
        available:
          stock.mode === 'none'
            ? null
            : typeof stock.available === 'number'
              ? stock.available
              : null,
        prices: (Array.isArray(variant.prices) ? variant.prices : [])
          .filter(isRecord)
          .filter((price) => price.retired !== true)
          .map((price) => ({
            id: String(price.id ?? ''),
            currency: String(price.currency ?? ''),
            amount:
              price.mode === 'fixed' && typeof price.amount === 'number'
                ? price.amount
                : null,
          })),
      };
    }),
  };
}

/**
 * Whether the live item still sells what the press showed, to this page's
 * seller (rule 4: the price shown is the price charged): 'open', or why not.
 */
export function compareSale(
  sale: PinnedSale,
  item: BuyItem | null,
  workspaceId: string
): 'open' | 'sold-out' | 'not-on-sale' {
  if (!item || item.id !== sale.itemId) return 'not-on-sale';
  if (item.seller.type !== 'workspace' || item.seller.id !== workspaceId)
    return 'not-on-sale';
  if (item.typeKey !== sale.typeKey) return 'not-on-sale';
  const variant = item.variants.find((one) => one.id === sale.variantId);
  const price = variant?.prices.find((one) => one.id === sale.priceId);
  if (
    !variant ||
    !price ||
    price.amount !== sale.amount ||
    price.currency.toLowerCase() !== sale.currency.toLowerCase()
  )
    return 'not-on-sale';
  if (variant.available !== null && variant.available < 1) return 'sold-out';
  return 'open';
}

/** The seller as /buy needs it: whether it can take an order now. */
export function readSellerCanSell(body: unknown): boolean {
  if (!isRecord(body)) throw new BuyUnreadable('the seller', 'error');
  const abilities = isRecord(body.abilities) ? body.abilities : null;
  return typeof abilities?.canSell === 'boolean'
    ? abilities.canSell
    : body.status === 'active';
}

/** Where /buy reads Buildbase; a seam so tests and the load script can stand in. */
export interface BuySources {
  /** The item; `fresh` skips the kept copy (POST). Null when it's gone. */
  item(itemId: string, fresh: boolean): Promise<BuyItem | null>;
  /** The seller by its id (sites.seller_ref); null when there is none. */
  seller(sellerRef: string): Promise<{ canSell: boolean } | null>;
  /** Buildbase's guest checkout for one item, as it answered. */
  checkout(
    itemId: string,
    body: Record<string, unknown>
  ): Promise<{ status: number; body: unknown }>;
}

/** The org id as Buildbase's API knows it: `<orgId>-<key>` outside production. */
const orgPath = (env: BuyEnv) => {
  const org = env.BUILDBASE_ORG_ID?.trim() ?? '';
  const key = env.BUILDBASE_ENVIRONMENT?.trim();
  return key ? `${org}-${key}` : org;
};

/** Whether the deploy has everything /buy needs to start a checkout. */
export function buyConfigured(env: BuyEnv): boolean {
  return Boolean(
    /^[0-9a-f]{24}$/i.test(env.BUILDBASE_ORG_ID?.trim() ?? '') &&
    env.BUILDBASE_API_TOKEN?.includes(':') &&
    checkoutOrigins(env).length
  );
}

/** One session per Worker isolate, from the org API key, for items.get. */
let kept: { token: string; sessionId: string; until: number } | null = null;

/** Forgets the kept session (tests). */
export function forgetBuySession() {
  kept = null;
}

/** Buildbase, from the Worker. Items are kept in `cache` up to 60 seconds. */
export function buildbaseBuy(
  env: BuyEnv,
  {
    fetchFn = fetch,
    cache,
    now = Date.now,
  }: { fetchFn?: typeof fetch; cache?: Cache; now?: () => number } = {}
): BuySources {
  const base = (env.BUILDBASE_SERVER_URL?.trim() || DEFAULT_SERVER).replace(
    /\/+$/,
    ''
  );
  const token = env.BUILDBASE_API_TOKEN?.trim() ?? '';
  const seconds = Math.min(
    ITEM_SECONDS,
    Math.max(0, Number(env.BUY_ITEM_SECONDS ?? ITEM_SECONDS) || 0)
  );
  const call = (path: string, init: RequestInit = {}) =>
    fetchFn(`${base}${path}`, {
      ...init,
      headers: {
        accept: 'application/json',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

  async function session(again: boolean) {
    if (!again && kept && kept.token === token && kept.until > now())
      return kept.sessionId;
    const answer = await call('/api/v1/public/token/exchange', {
      method: 'POST',
      body: JSON.stringify({
        token,
        expiresIn: 3600,
        reason: 'levuche.page checkout summary',
      }),
    });
    const body = (await answer.json().catch(() => null)) as {
      sessionId?: unknown;
      expiresIn?: unknown;
    } | null;
    if (!answer.ok || typeof body?.sessionId !== 'string')
      throw new BuyUnreadable('a session', 'error');
    const life = typeof body.expiresIn === 'number' ? body.expiresIn : 3600;
    // Renewed five minutes before it ends.
    kept = {
      token,
      sessionId: body.sessionId,
      until: now() + Math.max(60, life - 300) * 1000,
    };
    return kept.sessionId;
  }

  async function readItem(itemId: string): Promise<BuyItem | null> {
    const path = `/api/v1/public/items/${encodeURIComponent(itemId)}`;
    let answer = await call(path, {
      headers: { 'x-session-id': await session(false) },
    });
    if (answer.status === 401)
      answer = await call(path, {
        headers: { 'x-session-id': await session(true) },
      });
    const body: unknown = await answer.json().catch(() => null);
    const code = isRecord(body) ? body.code : undefined;
    if (answer.status === 404 && code === 'ITEM_NOT_FOUND') return null;
    if (answer.status === 503 && code === 'SELLING_UNAVAILABLE')
      throw new BuyUnreadable('an item', 'not-taking-orders');
    if (answer.status === 429) throw new BuyUnreadable('an item', 'busy');
    if (!answer.ok) throw new BuyUnreadable('an item', 'error');
    return readBuyItem(body);
  }

  const itemKey = (itemId: string) =>
    new Request(
      `https://cache.levuche.invalid/buy-item/${encodeURIComponent(itemId)}?org=${encodeURIComponent(orgPath(env))}`
    );

  return {
    async item(itemId, fresh) {
      if (seconds > 0 && !fresh) {
        const hit = await cache?.match(itemKey(itemId));
        if (hit) {
          const held = (await hit.json()) as {
            at: number;
            item: BuyItem | null;
          };
          if (now() - held.at <= seconds * 1000) return held.item;
        }
      }
      const item = await readItem(itemId);
      if (seconds > 0)
        await cache?.put(
          itemKey(itemId),
          new Response(JSON.stringify({ at: now(), item }), {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': `max-age=${seconds}`,
            },
          })
        );
      return item;
    },
    async seller(sellerRef) {
      const answer = await call(
        `/api/marketplace/sellers/${encodeURIComponent(sellerRef)}`,
        { headers: { authorization: `Bearer ${token}` } }
      );
      if (answer.status === 404) return null;
      if (!answer.ok) throw new BuyUnreadable('the seller', 'error');
      return { canSell: readSellerCanSell(await answer.json()) };
    },
    async checkout(itemId, body) {
      const answer = await call(
        `/api/v1/guest/${encodeURIComponent(orgPath(env))}/items/${encodeURIComponent(itemId)}/checkout`,
        { method: 'POST', body: JSON.stringify(body) }
      );
      return {
        status: answer.status,
        body: await answer.json().catch(() => null),
      };
    },
  };
}

/** The site, as /buy reads it beside findSite. */
interface BuySite {
  workspaceId: string;
  sellingAllowed: boolean;
  sellerRef: string | null;
}

async function buySite(db: D1Database, siteId: string) {
  const row = await db
    .prepare(
      `SELECT workspace_id AS workspaceId, selling_allowed AS sellingAllowed,
       seller_ref AS sellerRef FROM sites WHERE id = ?1`
    )
    .bind(siteId)
    .first<{
      workspaceId: string;
      sellingAllowed: 0 | 1;
      sellerRef: string | null;
    }>();
  return row
    ? ({
        workspaceId: row.workspaceId,
        sellingAllowed: row.sellingAllowed === 1,
        sellerRef: row.sellerRef,
      } satisfies BuySite)
    : null;
}

/** The Put on sale press the live version pins for one section, if any. */
export async function pinnedSale(
  db: D1Database,
  siteId: string,
  version: number,
  blockId: string
): Promise<PinnedSale | null> {
  return db
    .prepare(
      `SELECT c.item_id AS itemId, c.variant_id AS variantId,
       c.price_id AS priceId, c.amount, c.currency, c.type_key AS typeKey
       FROM version_sales p
       JOIN sale_confirmations c ON c.id = p.confirmation_id
       WHERE p.site_id = ?1 AND p.version = ?2 AND c.block_id = ?3
       ORDER BY c.confirmed_at DESC, c.rowid DESC LIMIT 1`
    )
    .bind(siteId, version, blockId)
    .first<PinnedSale>();
}

/** The published section at `blockId`, with what it sells. */
export function publishedSection(snapshot: SiteSnapshot, blockId: string) {
  for (const page of snapshot.pages) {
    const block = page.blocks.find((one) => one.id === blockId);
    if (!block) continue;
    const props = isRecord(block.props) ? block.props : {};
    const sell = isRecord(props.sell) ? props.sell : null;
    if (
      !sell ||
      typeof sell.itemId !== 'string' ||
      typeof sell.variantId !== 'string' ||
      typeof sell.priceId !== 'string' ||
      'planVersionId' in sell ||
      'creditPackageId' in sell
    )
      return null;
    const image =
      typeof props.image === 'string' && props.image.startsWith('https://')
        ? props.image
        : null;
    return {
      title: typeof props.title === 'string' ? props.title : '',
      image,
      imageAlt: typeof props.imageAlt === 'string' ? props.imageAlt : '',
      sell: {
        itemId: sell.itemId,
        variantId: sell.variantId,
        priceId: sell.priceId,
      },
    };
  }
  return null;
}

/** The creator's Terms, Refund and Privacy policies, as addresses. */
export function buyPolicies(
  snapshot: SiteSnapshot,
  policies: readonly ShownPolicy[],
  root: string
) {
  // Links were checked when they were saved (https, ui's isSafeHref).
  const linked = readLegal(snapshot.legal, () => true);
  const href = (kind: 'terms' | 'refund' | 'privacy') => {
    const written = policies.find((one) => one.kind === kind);
    return written ? `${root}/${written.slug}` : linked[kind];
  };
  return {
    terms: href('terms'),
    refund: href('refund'),
    privacy: href('privacy'),
  };
}

/** What the summary or its state page shows; the Renderer draws it. */
export interface BuyView {
  state: 'open' | BuyState;
  /** The live version, for the creator's theme; none when there isn't one. */
  snapshot: SiteSnapshot | null;
  /** The product's name, from Buildbase (or the section while it can't be read). */
  title: string;
  image: string | null;
  imageAlt: string;
  /** The price as it will be charged. */
  price: { amount: number; currency: string } | null;
  typeKey: string | null;
  /** Who sells it: "Sold by …". */
  seller: string;
  policies: { terms?: string; refund?: string; privacy?: string };
  /** The written policies the live version pins, for the footer. */
  shown: ShownPolicy[];
  refundText: string | null;
  /** Whether the EU box is drawn. */
  waiver: boolean;
  /** This summary's own path, where the form posts and Try again goes. */
  action: string;
  /** The creator's page, for Back to the page. */
  back: string;
  /** What was typed, and what the check refused, after a failed check. */
  values?: { name?: string; email?: string };
  invalid?: { name?: boolean; email?: boolean; euConsent?: boolean };
}

/** The buyer's form, checked. Anything else in the body is ignored. */
export function readBuyForm(form: URLSearchParams, waiver: boolean) {
  const name = (form.get('name') ?? '').trim().replace(/\s+/g, ' ');
  const email = (form.get('email') ?? '').trim();
  const ticked = form.get('euConsent') === 'yes';
  const invalid = {
    name: !name || name.length > 100,
    email:
      email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email),
    euConsent: waiver && !ticked,
  };
  return {
    name,
    email,
    ticked: waiver && ticked,
    invalid:
      invalid.name || invalid.email || invalid.euConsent ? invalid : null,
  };
}

/** What the caller of decideBuy knows of the request and the site. */
export interface BuyRequest {
  method: 'GET' | 'HEAD' | 'POST';
  request: Request;
  url: URL;
  site: Located;
  siteId: string;
  status: string;
  liveVersion: number;
  blockId: string;
  /** A snapshot of the live version (serve.ts's versionSnapshot). */
  snapshot: SiteSnapshot | null;
}

/** What /buy answers: a page to draw, a redirect, or nothing here (404). */
export type BuyAnswer =
  | { kind: 'view'; status: number; view: BuyView }
  | { kind: 'redirect'; location: string }
  | { kind: 'forbidden' }
  | { kind: 'missing' }
  | { kind: 'error' };

/**
 * The site's own address on this request, from the request itself (in
 * local dev its port and http too), with the dev host's /<handle>.
 */
export const buyRoot = (url: URL, site: Located) =>
  `${url.origin}${new URL(site.base).pathname.replace(/\/+$/, '')}`;

/** The buyer's country as Cloudflare saw it: two letters, or nothing. */
function country(request: Request) {
  const value = (request as unknown as { cf?: { country?: unknown } }).cf
    ?.country;
  return typeof value === 'string' && /^[A-Z]{2}$/.test(value) && value !== 'XX'
    ? value
    : undefined;
}

/** Buildbase's guest checkout refusal, as a state; null when it isn't one. */
function refusedAs(status: number, body: unknown): BuyState | 'form' | null {
  const code = isRecord(body) ? body.code : undefined;
  if (status === 429) return 'busy';
  if (code === 'OUT_OF_STOCK') return 'sold-out';
  if (
    code === 'SELLER_CANNOT_SELL' ||
    code === 'SELLING_UNAVAILABLE' ||
    code === 'GUESTS_NOT_ALLOWED'
  )
    return 'not-taking-orders';
  if (code === 'ITEM_NOT_FOUND') return 'not-on-sale';
  if (code === 'CHECKOUT_REFUSED') {
    const problems =
      isRecord(body) && Array.isArray(body.problems) ? body.problems : [];
    return problems.some((one) => isRecord(one) && one.path === 'email')
      ? 'form'
      : 'not-on-sale';
  }
  return null;
}

/**
 * Whether a POST came from a page at this same origin. Origin must be ours;
 * or, since /buy sends Referrer-Policy: no-referrer and browsers then send
 * `Origin: null` with a form's POST (the Fetch standard), "null" counts only
 * with `Sec-Fetch-Site: same-origin`, which a page can't set. Anything
 * else, a missing Origin included, is refused.
 */
export function fromThisSite(request: Request, url: URL) {
  const origin = request.headers.get('Origin');
  if (origin === url.origin) return true;
  return (
    origin === 'null' &&
    request.headers.get('Sec-Fetch-Site') === 'same-origin'
  );
}

/**
 * Decides what /buy answers. GET reads the published section, its pinned
 * press, the switches and the item (kept up to 60 s); POST adds Origin,
 * our limit, the form, a fresh item, the seller and the checkout.
 */
export async function decideBuy(
  db: D1Database,
  env: BuyEnv,
  sources: BuySources,
  given: BuyRequest
): Promise<BuyAnswer> {
  const { request, url, site, blockId, method, snapshot } = given;
  const post = method === 'POST';
  const root = buyRoot(url, site);
  const basePath = new URL(root).pathname.replace(/\/+$/, '');

  // Only a form on this site's own pages posts here.
  if (post && !fromThisSite(request, url)) return { kind: 'forbidden' };

  // A section the live version doesn't have, or that sells nothing: no page.
  if (!snapshot) return { kind: 'missing' };
  const section = publishedSection(snapshot, blockId);
  if (!section) return { kind: 'missing' };

  const waiver = env.BUY_EU_WAIVER === 'on';
  const [policies, sale, row, killSwitchOn] = await Promise.all([
    pinnedPolicies(db, given.siteId, given.liveVersion),
    pinnedSale(db, given.siteId, given.liveVersion, blockId),
    buySite(db, given.siteId),
    readKillSwitch(db),
  ]);
  const links = buyPolicies(snapshot, policies, root);
  const home = snapshot.pages.find((one) => one.path === '');
  const siteName = home ? shareText(home, site.handle).title : site.handle;
  const view = (
    state: BuyView['state'],
    item: BuyItem | null,
    extra: Partial<BuyView> = {}
  ): BuyAnswer => ({
    kind: 'view',
    status: extra.invalid ? BUY_STATUS.invalid : BUY_STATUS[state],
    view: {
      state,
      snapshot,
      title: item?.title || section.title || siteName,
      image: section.image,
      imageAlt: section.imageAlt,
      price:
        sale && item && state === 'open'
          ? { amount: sale.amount, currency: sale.currency }
          : null,
      typeKey: item?.typeKey ?? null,
      seller: item?.seller.displayName || siteName,
      policies: links,
      shown: policies,
      refundText: item?.refundPolicy ?? null,
      waiver,
      action: `${basePath}/buy/${blockId}`,
      back: `${basePath}/`,
      ...extra,
    },
  });

  // Never put on sale in this version: nothing to buy.
  if (!sale || sale.itemId !== section.sell.itemId)
    return view('not-on-sale', null);

  // Every switch, the page's status, its seller and the deploy's settings.
  const open =
    given.status === 'live' &&
    row !== null &&
    row.sellerRef !== null &&
    sellingOpen(row, { env: { SELLING: env.SELLING }, killSwitchOn }) &&
    buyConfigured(env) &&
    Boolean(links.terms && links.refund && links.privacy);
  if (!open || !row) return view('not-taking-orders', null);

  // Our own limit, before any call to Buildbase.
  if (post) {
    const address = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    try {
      const counted = await env.BUY_LIMITER?.limit({
        key: `buy:${site.handle}:${address}`,
      });
      if (counted && !counted.success) return view('busy', null);
    } catch {
      return view('busy', null);
    }
  }

  // The form, before anything is asked of Buildbase. Only name, email and
  // the box are read: a price or an item in the body means nothing here.
  let form: ReturnType<typeof readBuyForm> | null = null;
  if (post) {
    const length = Number(request.headers.get('Content-Length') ?? 0);
    const text = length > MAX_BODY ? '' : await request.text();
    form = readBuyForm(
      new URLSearchParams(text.length > MAX_BODY ? '' : text),
      waiver
    );
  }

  let item: BuyItem | null;
  let canSell = true;
  try {
    [item, canSell] = await Promise.all([
      sources.item(sale.itemId, post),
      post
        ? sources.seller(row.sellerRef!).then((one) => one?.canSell === true)
        : Promise.resolve(true),
    ]);
  } catch (error) {
    const state = error instanceof BuyUnreadable ? error.state : 'error';
    console.error(
      JSON.stringify({ message: 'buy-read-failed', state, method })
    );
    return state === 'error' ? { kind: 'error' } : view(state, null);
  }
  if (!canSell) return view('not-taking-orders', item);
  const compared = compareSale(sale, item, row.workspaceId);
  if (compared !== 'open') return view(compared, item);
  if (!post || !form) return view('open', item);

  if (form.invalid)
    return view('open', item, {
      values: { name: form.name, email: form.email },
      invalid: form.invalid,
    });

  const origins = checkoutOrigins(env);
  const back = buyReturnUrls(root, blockId);
  const buyerCountry = country(request);
  let answer: { status: number; body: unknown };
  try {
    answer = await sources.checkout(sale.itemId, {
      variantId: sale.variantId,
      priceId: sale.priceId,
      quantity: 1,
      amount: sale.amount,
      successUrl: back.successUrl,
      cancelUrl: back.cancelUrl,
      name: form.name,
      email: form.email,
      ...(buyerCountry ? { buyerCountry } : {}),
    });
  } catch {
    console.error(
      JSON.stringify({ message: 'buy-checkout-failed', status: 'network' })
    );
    return { kind: 'error' };
  }
  if (answer.status !== 200 || !isRecord(answer.body)) {
    const state = refusedAs(answer.status, answer.body);
    console.error(
      JSON.stringify({
        message: 'buy-checkout-refused',
        status: answer.status,
        code: isRecord(answer.body) ? (answer.body.code ?? null) : null,
      })
    );
    if (state === 'form')
      return view('open', item, {
        values: { name: form.name, email: form.email },
        invalid: { email: true },
      });
    return state ? view(state, item) : { kind: 'error' };
  }

  const order = isRecord(answer.body.order) ? answer.body.order : {};
  const orderId = typeof order._id === 'string' ? order._id : null;
  const checkoutUrl = answer.body.url;
  if (form.ticked && orderId)
    try {
      // Insert-only, once per order (rule 5): the order, never the buyer.
      await recordBuyerConsent(db, {
        orderId,
        siteId: given.siteId,
        blockId,
        itemId: sale.itemId,
        kind: 'digital-content-waiver',
        wordingVersion: WAIVER_WORDING_VERSION,
      });
    } catch {
      // Without the record the box means nothing: the buyer isn't sent on.
      console.error(JSON.stringify({ message: 'buy-consent-not-recorded' }));
      return { kind: 'error' };
    }
  // A free claim completes at once and has no payment page.
  if (checkoutUrl === null && orderId)
    return { kind: 'redirect', location: back.successUrl };
  if (!allowedCheckout(checkoutUrl, origins)) {
    console.error(JSON.stringify({ message: 'buy-checkout-host-refused' }));
    return { kind: 'error' };
  }
  return { kind: 'redirect', location: checkoutUrl as string };
}
