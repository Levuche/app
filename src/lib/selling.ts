/*
 * The selling context the publish checks compare a draft with (#192), and
 * the only code in the app that asks Buildbase about selling: the page's
 * seller (workspaces.selling.list) and the items its sections sell
 * (items.get), as the signed-in creator's session. Everything else comes
 * from the app's own records (src/lib/selling/), the switches, the page's
 * policies and, through small seams, the packs it owns and the Seller
 * terms versions in effect.
 *
 * Fail closed (levuche-selling rule 8): any error, from Buildbase or the
 * database, answers `cant-check`, and nothing publishes until it answers.
 *
 * Free sections go ahead (rule 14): for a draft with no selling and no
 * pack sections, loadSellingContext reads nothing and asks nothing; it
 * answers `free` at once.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { cleanSellRef, isSafeHref, type ItemSell, sellKind } from '@levuche/ui';
import { legalLinks, type WrittenPolicy } from './legal.ts';
import { readSellerContact } from './seller-contact.ts';
import { type BuyItem, readBuyItem } from './selling/buy.ts';
import { givesLink, readCallSetup } from './selling/call-links.ts';
import { CALL_TYPE, callOf, slotsOf } from './selling/calls.ts';
import { readLivePrice } from './selling/price-terms.ts';
import {
  MEMBERS_RESOURCE,
  MEMBERSHIP_TYPE,
  readMembership,
} from './selling/memberships.ts';
import { readService, SERVICE_TYPE } from './selling/services.ts';
import {
  isShipped,
  readItemShipping,
  readRates,
  readTypeShipping,
  SHIPPED_TYPE,
  type Shipping,
  shippedVariant,
} from './selling/shipped.ts';
import { pageTermsCurrent, pressedCard } from './selling/current.ts';
import {
  type BuildbaseFeeRule,
  type MinorAmount,
  feeRuleHash,
  readFeeRule,
  stripeEstimateFor,
} from './selling/fees.ts';
import { readFeeLimit } from './selling/fee-year.ts';
import {
  type SellerTermsVersion,
  sellerTermsVersions,
} from './selling/decisions.ts';
import {
  type DraftLike,
  type LiveItem,
  unoffered,
  type SellingCheck,
  type SellingContext,
  sellingGates,
  sellingSections,
} from './selling/gates.ts';
import { summaryOf } from './selling/products.ts';
import { sellingRecords } from './selling/records.ts';
import {
  readSaleDetail,
  readSalesPage,
  type SaleDetail,
  type SalesPage,
} from './selling/sales.ts';
import { sectionName } from './section-menu.ts';
import {
  type TermsChangeCard,
  termsChangeCard,
} from './selling/terms-change.ts';
import {
  agreementsSkipped,
  readKillSwitch,
  type SellingEnv,
  sellingOpen,
} from './selling/switches.ts';

/** The page's seller, as the checks need it. */
export interface SellerState {
  canSell: boolean;
  /** Stripe has payouts off while the seller can still sell: a warning. */
  payoutsPaused: boolean;
  /** Buildbase's id of the seller, for `keepSellerRef`. */
  id?: string;
  /**
   * It sold before and can't now: the Levuche team paused it ('team'), or
   * its account needs something or closed ('account'). Absent while it
   * sells, and before it ever could.
   */
  stopped?: SellerStopped;
}

/** Why a seller who was set up can't sell now. */
export type SellerStopped = 'team' | 'account';

/** Where the context's outside facts come from: Buildbase, and two seams. */
export interface SellingSources {
  /** The page's seller (workspaces.selling.list); null before it sells. */
  seller(workspaceId: string): Promise<SellerState | null>;
  /** An item as a buyer sees it (items.get); null when it's gone. */
  item(itemId: string): Promise<LiveItem | null>;
  /**
   * The workspace's own published items (workspaces.items.list), for the
   * product picker (#188): the first 100, newest first.
   */
  items(workspaceId: string): Promise<LiveItem[]>;
  /**
   * Which of an item's variants give buyers something now (#357), by
   * variant id, read as its seller (workspaces.items.get, and
   * workspaces.releases.list for a file's series).
   */
  contents(workspaceId: string, itemId: string): Promise<ItemContents>;
  /**
   * What the workspace can send a shipped product with (#349): where its
   * item type ships (item-types) and the creator's rates
   * (workspaces.shippingRates.list). Null when the type ships nowhere.
   * Asked only for a page selling something shipped.
   */
  shipping(workspaceId: string): Promise<Shipping | null>;
  /**
   * Whether every booked call gets a meeting link from the creator's own
   * setting in Bookings (#265, workspaces.calendarSync). Asked only for a
   * page selling a call that has no link or place of its own.
   */
  callLinks(workspaceId: string): Promise<boolean>;
  /**
   * Levuche's fee rule now (`selling.feeRule` on the same answer as the
   * seller), null when it takes no fee (#198).
   */
  feeRule(workspaceId: string): Promise<BuildbaseFeeRule | null>;
  /**
   * The most the fee takes from a page in a year (fee-year.ts), null for no
   * limit. Only ever a line under the fee, so it never fails a check.
   */
  feeLimit?(workspaceId: string): Promise<MinorAmount | null>;
  /** The Seller terms versions published (#187 reads them for Start selling). */
  termsVersions():
    readonly SellerTermsVersion[] | Promise<readonly SellerTermsVersion[]>;
}

/** How long one Buildbase answer may take before the check gives up. */
const TIMEOUT_MS = 5000;

/** A Buildbase answer the checks can't use: they fail closed. */
class SellingUnreadable extends Error {
  constructor(what: string, status: number | string) {
    super(`Buildbase did not answer ${what} (${status})`);
    this.name = 'SellingUnreadable';
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The seller from Buildbase's answer, or null when there is none. */
export function readSeller(body: unknown): SellerState | null {
  if (!isRecord(body)) throw new SellingUnreadable('the seller', 'shape');
  const seller = body.seller;
  if (seller === null) return null;
  if (!isRecord(seller)) throw new SellingUnreadable('the seller', 'shape');
  const abilities = isRecord(seller.abilities) ? seller.abilities : null;
  // Buildbase works abilities out with the app's approval setting; an
  // older answer without them can sell only while active.
  const canSell =
    typeof abilities?.canSell === 'boolean'
      ? abilities.canSell
      : seller.status === 'active';
  const id = seller._id ?? seller.id;
  const stopped: SellerStopped | null = canSell
    ? null
    : seller.status === 'paused' || isRecord(seller.pausedByOrg)
      ? 'team'
      : typeof seller.firstActiveAt === 'string' && seller.firstActiveAt
        ? 'account'
        : null;
  return {
    canSell,
    ...(stopped ? { stopped } : {}),
    ...(typeof id === 'string' && id ? { id } : {}),
    // Only a warning while it can sell: before, seller-not-ready says it.
    payoutsPaused:
      canSell &&
      (abilities?.canGetPaid === false ||
        (typeof seller.payoutsDisabledReason === 'string' &&
          seller.payoutsDisabledReason !== '')),
  };
}

/** An item from Buildbase's answer, trimmed to what the checks compare. */
export function readItem(body: unknown): LiveItem | null {
  if (!isRecord(body) || typeof body._id !== 'string')
    throw new SellingUnreadable('an item', 'shape');
  // Only a published or unlisted item can be bought.
  if (body.status !== 'published' && body.status !== 'unlisted') return null;
  const seller = isRecord(body.seller) ? body.seller : {};
  const subject = isRecord(seller.subject) ? seller.subject : {};
  const variants = Array.isArray(body.variants) ? body.variants : [];
  return {
    id: body._id,
    title: typeof body.title === 'string' ? body.title : '',
    ...summaryOf(body),
    typeKey: typeof body.typeKey === 'string' ? body.typeKey : '',
    seller: { type: String(subject.type ?? ''), id: String(subject.id ?? '') },
    // A free item can't have them (#365, decision 7): free-countries.
    buyerCountries: Array.isArray(body.buyerCountries)
      ? body.buyerCountries.filter(
          (code): code is string => typeof code === 'string'
        )
      : [],
    ...(body.typeKey === SERVICE_TYPE ? { service: readService(body) } : {}),
    ...(body.typeKey === MEMBERSHIP_TYPE
      ? { membership: readMembership(body) }
      : {}),
    ...(isShipped(body.typeKey) ? { ships: readItemShipping(body) } : {}),
    // A call's times (#369), for its length, zone and rules.
    ...(callOf(body) ? { call: callOf(body) } : {}),
    variants: variants.filter(isRecord).map((variant) => ({
      id: String(variant.id ?? ''),
      ...(isShipped(body.typeKey) ? shippedVariant(variant) : {}),
      ...slotsOf(variant),
      prices: (Array.isArray(variant.prices) ? variant.prices : [])
        .filter(isRecord)
        .filter((price) => price.retired !== true)
        .map(readLivePrice),
    })),
  };
}

/** Each variant of an item: true when it gives buyers something now. */
export type ItemContents = Readonly<Record<string, boolean>>;

/** A benefit as its seller reads it, trimmed to what readContents needs. */
interface SellerBenefit {
  id: string;
  kind: string;
  seriesId?: string;
  url?: string;
  text?: string;
  resourceType?: string;
}

/** The file series an item's file benefits name, to read their releases. */
export function fileSeries(body: unknown): string[] {
  if (!isRecord(body) || !Array.isArray(body.benefits)) return [];
  return [
    ...new Set(
      body.benefits.flatMap((one) =>
        isRecord(one) &&
        one.kind === 'file' &&
        typeof one.seriesId === 'string' &&
        one.seriesId !== ''
          ? [one.seriesId]
          : []
      )
    ),
  ];
}

/**
 * Which variants of an item, as its seller reads it, give buyers something
 * now (#357): a file whose series has a published release, a link with an
 * address, a message with words, a key, or any other benefit Buildbase
 * delivers. A variant takes the benefits its `benefitIds` name, or all of
 * them when it names none. A draft release gives nothing, so a download
 * with only that can't go on sale.
 */
export function readContents(
  body: unknown,
  published: ReadonlySet<string>
): ItemContents {
  if (!isRecord(body) || !Array.isArray(body.variants))
    throw new SellingUnreadable('an item’s contents', 'shape');
  const benefits: SellerBenefit[] = (
    Array.isArray(body.benefits) ? body.benefits : []
  )
    .filter(isRecord)
    .map((one) => ({
      id: String(one.id ?? ''),
      kind: String(one.kind ?? ''),
      seriesId: typeof one.seriesId === 'string' ? one.seriesId : undefined,
      url: typeof one.url === 'string' ? one.url : undefined,
      text: typeof one.text === 'string' ? one.text : undefined,
      resourceType:
        typeof one.resourceType === 'string' ? one.resourceType : undefined,
    }));
  // Custom work (#348) is the seller's own step after paying: only a
  // `manual` benefit gives the order something to mark Started and
  // Delivered.
  const service = body.typeKey === SERVICE_TYPE;
  const membership = body.typeKey === MEMBERSHIP_TYPE;
  const gives = (one: SellerBenefit) => {
    if (service) return one.kind === 'manual';
    // A membership (#346) gives access to the page's members area.
    if (membership)
      return one.kind === 'access' && one.resourceType === MEMBERS_RESOURCE;
    if (one.kind === 'file')
      return one.seriesId !== undefined && published.has(one.seriesId);
    if (one.kind === 'link') return Boolean(one.url?.trim());
    if (one.kind === 'message') return Boolean(one.text?.trim());
    return one.kind !== '';
  };
  return Object.fromEntries(
    body.variants.filter(isRecord).map((variant) => {
      const named = Array.isArray(variant.benefitIds)
        ? variant.benefitIds.filter(
            (id): id is string => typeof id === 'string'
          )
        : [];
      const its = named.length
        ? benefits.filter((one) => named.includes(one.id))
        : benefits;
      return [String(variant.id ?? ''), its.some(gives)];
    })
  );
}

/**
 * Buildbase's selling routes, as the creator's session. `sessionId` is the
 * dashboard's cookie or an agent's token session.
 */
export function buildbaseSelling({
  serverUrl,
  sessionId,
  fetchFn = fetch,
}: {
  serverUrl: string;
  sessionId: string | null | undefined;
  fetchFn?: typeof fetch;
}): Pick<
  SellingSources,
  | 'seller'
  | 'item'
  | 'items'
  | 'feeRule'
  | 'feeLimit'
  | 'contents'
  | 'shipping'
  | 'callLinks'
> {
  const base = serverUrl.replace(/\/+$/, '');
  const get = (path: string) => {
    if (!sessionId) throw new SellingUnreadable(path, 'no session');
    return fetchFn(`${base}${path}`, {
      headers: { 'x-session-id': sessionId, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  };
  return {
    async seller(workspaceId) {
      const answer = await get(
        `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/selling`
      );
      if (!answer.ok) throw new SellingUnreadable('the seller', answer.status);
      return readSeller(await answer.json());
    },
    async feeRule(workspaceId) {
      const answer = await get(
        `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/selling`
      );
      if (!answer.ok) throw new SellingUnreadable('the fee', answer.status);
      const body: unknown = await answer.json();
      if (!isRecord(body) || !isRecord(body.selling))
        throw new SellingUnreadable('the fee', 'shape');
      try {
        return readFeeRule(body.selling.feeRule ?? null);
      } catch {
        throw new SellingUnreadable('the fee', 'shape');
      }
    },
    async feeLimit(workspaceId) {
      try {
        const answer = await get(
          `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/selling`
        );
        const body: unknown = answer.ok ? await answer.json() : null;
        return isRecord(body) && isRecord(body.selling)
          ? readFeeLimit(body.selling.feeYearlyLimit)
          : null;
      } catch {
        return null;
      }
    },
    async item(itemId) {
      const answer = await get(
        `/api/v1/public/items/${encodeURIComponent(itemId)}`
      );
      if (answer.status === 404) {
        const body = (await answer.json().catch(() => null)) as {
          code?: unknown;
        } | null;
        if (body?.code === 'ITEM_NOT_FOUND') return null;
      }
      if (!answer.ok) throw new SellingUnreadable('an item', answer.status);
      return readItem(await answer.json());
    },
    async shipping(workspaceId) {
      const [type, rates] = await Promise.all([
        get(`/api/v1/public/item-types/${SHIPPED_TYPE}`),
        get(
          `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/shipping-rates`
        ),
      ]);
      if (!type.ok)
        throw new SellingUnreadable('where products ship', type.status);
      if (!rates.ok)
        throw new SellingUnreadable('the shipping rates', rates.status);
      const reach = readTypeShipping(await type.json());
      const list = readRates(await rates.json());
      if (!list) throw new SellingUnreadable('the shipping rates', 'shape');
      return reach ? { ...reach, rates: list } : null;
    },
    async callLinks(workspaceId) {
      const answer = await get(
        `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/calendar-sync`
      );
      if (!answer.ok)
        throw new SellingUnreadable('the meeting links', answer.status);
      const setup = readCallSetup(await answer.json());
      if (!setup) throw new SellingUnreadable('the meeting links', 'shape');
      return givesLink(setup);
    },
    async contents(workspaceId, itemId) {
      const at = `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}`;
      const answer = await get(`${at}/items/${encodeURIComponent(itemId)}`);
      if (!answer.ok)
        throw new SellingUnreadable('an item’s contents', answer.status);
      const body: unknown = await answer.json();
      const series = fileSeries(body);
      const released = await Promise.all(
        series.map(async (seriesId) => {
          const page = await get(
            `${at}/releases?seriesId=${encodeURIComponent(seriesId)}&status=published&limit=1`
          );
          if (!page.ok)
            throw new SellingUnreadable('a file’s releases', page.status);
          const list: unknown = await page.json();
          if (!isRecord(list) || !Array.isArray(list.docs))
            throw new SellingUnreadable('a file’s releases', 'shape');
          return list.docs.length > 0;
        })
      );
      return readContents(
        body,
        new Set(series.filter((_, at) => released[at]))
      );
    },
    async items(workspaceId) {
      const answer = await get(
        `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/items?status=published&limit=100`
      );
      if (!answer.ok) throw new SellingUnreadable('the items', answer.status);
      const body: unknown = await answer.json();
      if (!isRecord(body) || !Array.isArray(body.docs))
        throw new SellingUnreadable('the items', 'shape');
      return body.docs
        .map(readItem)
        .filter((item): item is LiveItem => item !== null);
    },
  };
}

/**
 * An item with what its buy page shows: the seller's name and refund text
 * (#189, See what buyers see), read as the creator's session, the same
 * items.get the buy page reads. Null when it's gone or can't be bought.
 */
export async function readItemForBuyers({
  serverUrl,
  sessionId,
  itemId,
  variantId,
  fetchFn = fetch,
}: {
  serverUrl: string;
  sessionId: string | null | undefined;
  itemId: string;
  variantId: string;
  fetchFn?: typeof fetch;
}): Promise<(BuyItem & { live: LiveItem }) | null> {
  if (!sessionId) throw new SellingUnreadable('an item', 'no session');
  const answer = await fetchFn(
    `${serverUrl.replace(/\/+$/, '')}/api/v1/public/items/${encodeURIComponent(itemId)}`,
    {
      headers: { 'x-session-id': sessionId, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  );
  if (answer.status === 404) return null;
  if (!answer.ok) throw new SellingUnreadable('an item', answer.status);
  const read = readBuyItem(await answer.json(), variantId);
  return read && { ...read.buy, live: read.live };
}

/**
 * A page of the workspace's sales (#438), as its seller reads them
 * (workspaces.sales.list), read as the creator's session: Buildbase checks
 * `workspace:selling:view` again. 50 orders a page, newest first.
 */
export async function readSales({
  serverUrl,
  sessionId,
  workspaceId,
  page = 1,
  fetchFn = fetch,
}: {
  serverUrl: string;
  sessionId: string | null | undefined;
  workspaceId: string;
  page?: number;
  fetchFn?: typeof fetch;
}): Promise<SalesPage> {
  if (!sessionId) throw new SellingUnreadable('the sales', 'no session');
  const query = new URLSearchParams({ limit: '50', page: String(page) });
  const answer = await fetchFn(
    `${serverUrl.replace(/\/+$/, '')}/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/sales?${query}`,
    {
      headers: { 'x-session-id': sessionId, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  );
  if (!answer.ok) throw new SellingUnreadable('the sales', answer.status);
  const read = readSalesPage(await answer.json());
  if (!read) throw new SellingUnreadable('the sales', 'shape');
  return read;
}

/** Pages of sales asked for at once: a Worker holds six connections open. */
const SALES_AT_ONCE = 5;

/**
 * Every paid order of the workspace, newest first, as their sheets show
 * them (#1065): Buildbase's sales list takes no search, so Selling >
 * Orders reads them whole and searches, filters and sorts them itself.
 * Up to `max` orders (50 a page); `more` when there were more than that.
 * The first page says how many there are, so the rest are asked for a few
 * at a time (SALES_AT_ONCE), not one after another.
 * Read as the creator's session: Buildbase checks
 * `workspace:selling:view` again. Nothing is kept.
 */
export async function readAllSales({
  serverUrl,
  sessionId,
  workspaceId,
  max,
  fetchFn = fetch,
}: {
  serverUrl: string;
  sessionId: string | null | undefined;
  workspaceId: string;
  max: number;
  fetchFn?: typeof fetch;
}): Promise<{ orders: SaleDetail[]; more: boolean }> {
  if (!sessionId) throw new SellingUnreadable('the sales', 'no session');
  const readPage = async (page: number) => {
    const query = new URLSearchParams({ limit: '50', page: String(page) });
    const answer = await fetchFn(
      `${serverUrl.replace(/\/+$/, '')}/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/sales?${query}`,
      {
        headers: { 'x-session-id': sessionId, accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    if (!answer.ok) throw new SellingUnreadable('the sales', answer.status);
    const body = (await answer.json()) as {
      docs?: unknown;
      hasNextPage?: unknown;
      totalDocs?: unknown;
    };
    if (!Array.isArray(body.docs))
      throw new SellingUnreadable('the sales', 'shape');
    return { ...body, docs: body.docs };
  };
  const orders: SaleDetail[] = [];
  const pages = Math.max(1, Math.ceil(max / 50));
  // How far Buildbase said the orders go; with no answer, a page at a time.
  let known = 1;
  for (let page = 1; page <= pages;) {
    const last = Math.min(
      pages,
      Math.max(page, Math.min(known, page + SALES_AT_ONCE - 1))
    );
    const answers = await Promise.all(
      Array.from({ length: last - page + 1 }, (_, at) => readPage(page + at))
    );
    for (const { docs, hasNextPage, totalDocs } of answers) {
      for (const doc of docs) {
        const order = readSaleDetail(doc);
        if (order) orders.push(order);
      }
      if (hasNextPage !== true) return { orders, more: false };
      known = Math.ceil(Number(totalDocs) / 50) || 1;
    }
    page = last + 1;
  }
  return { orders, more: true };
}

/**
 * Every subscription the workspace sells, newest first (#386), for Selling >
 * Members: up to `max`, 100 a page, and whether there were more. Read as the
 * creator's session, as readAllSales is. Nothing is kept.
 */
export async function readAllMembers({
  serverUrl,
  sessionId,
  workspaceId,
  max,
  fetchFn = fetch,
}: {
  serverUrl: string;
  sessionId: string | null | undefined;
  workspaceId: string;
  max: number;
  fetchFn?: typeof fetch;
}): Promise<{ members: unknown[]; more: boolean }> {
  if (!sessionId) throw new SellingUnreadable('the members', 'no session');
  const members: unknown[] = [];
  for (let page = 1; members.length < max; page++) {
    const query = new URLSearchParams({ limit: '100', page: String(page) });
    const answer = await fetchFn(
      `${serverUrl.replace(/\/+$/, '')}/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/sales/subscriptions?${query}`,
      {
        headers: { 'x-session-id': sessionId, accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    if (!answer.ok) throw new SellingUnreadable('the members', answer.status);
    const body = (await answer.json()) as {
      docs?: unknown;
      hasNextPage?: unknown;
    };
    if (!Array.isArray(body.docs))
      throw new SellingUnreadable('the members', 'shape');
    members.push(...body.docs);
    if (body.hasNextPage !== true || !body.docs.length)
      return { members, more: false };
  }
  return { members, more: true };
}

/** The sources for a dashboard page or an agent tool, by its session. */
export function sellingSources(
  config: {
    serverUrl: string;
    sessionId: string | null | undefined;
  },
  overrides: Partial<SellingSources> = {}
): SellingSources {
  return {
    ...buildbaseSelling(config),
    // A test build lists its own (SELLER_TERMS_VERSIONS in e2e/e2e.env).
    termsVersions: () => sellerTermsVersions(process.env),
    ...overrides,
  };
}

/** The policies a selling page needs, from its links and written policies. */
export function sellingPolicies(
  legal: unknown,
  written: readonly WrittenPolicy[]
): SellingContext['policies'] {
  const linked = new Set(legalLinks(legal, isSafeHref).map((one) => one.kind));
  const has = (kind: 'terms' | 'refund' | 'privacy') =>
    linked.has(kind) ||
    written.some((one) => one.kind === kind && one.newest !== null);
  return {
    terms: has('terms'),
    refund: has('refund'),
    privacy: has('privacy'),
  };
}

/**
 * Whether the page has a Shipping and returns policy, written in Levuche
 * and published (#349): what a page that ships what it sells also needs.
 */
export const hasShippingPolicy = (written: readonly WrittenPolicy[]) =>
  written.some((one) => one.kind === 'shipping' && one.newest !== null);

/**
 * The selling policies that have a draft waiting but count for nothing
 * yet: written in Levuche, never published, and not linked either. Start
 * selling says "Draft, not published yet" for them, not "Not written yet".
 */
export function sellingPolicyDrafts(
  legal: unknown,
  written: readonly WrittenPolicy[]
): { terms: boolean; refund: boolean; privacy: boolean } {
  const counted = sellingPolicies(legal, written);
  const waiting = (kind: 'terms' | 'refund' | 'privacy') =>
    !counted[kind] &&
    written.some((one) => one.kind === kind && one.draft === true);
  return {
    terms: waiting('terms'),
    refund: waiting('refund'),
    privacy: waiting('privacy'),
  };
}

export interface SellingLoad {
  db: D1Database;
  workspaceId: string;
  site: { id: string; sellingAllowed: boolean; sellingHolder: string | null };
  /** The draft, or the editor's page as `{ pages: [{ blocks }] }`. */
  draft: DraftLike;
  /** The page's policy links (sites.legal), as saved. */
  legal: unknown;
  /** Its written policies (policyStore.list). */
  policies: readonly WrittenPolicy[];
  paid: boolean;
  /** The workspace's members' user ids, to find the account holder. */
  members: ReadonlySet<string>;
  env: SellingEnv;
  sources: SellingSources;
  prices?: SellingContext['prices'];
  now?: Date;
}

/**
 * The selling context for a draft and the check over it. `free`, with no
 * read at all, for a draft of free sections; `cant-check` when anything
 * fails to answer.
 */
export async function loadSellingContext(
  load: SellingLoad
): Promise<{ check: SellingCheck; context: SellingContext | null }> {
  const selling = sellingSections(load.draft);
  if (!selling.length && !unoffered(load.draft).length)
    return { check: { state: 'free' }, context: null };
  try {
    const context = await readContext(load, selling.length > 0);
    return { check: sellingGates(load.draft, context), context };
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Could not check selling',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return { check: { state: 'cant-check' }, context: null };
  }
}

/**
 * A page's selling as an agent's get_selling_status reads it (#193): the
 * context a page that sells is checked with (its seller, Seller terms,
 * account holder, policies and switches), read even before the draft has
 * a selling section, and the checks over the draft. Null when anything
 * fails to answer (fail closed). Only for a page whose selling is visible:
 * the caller asks nothing for any other.
 */
export async function loadSellingStatus(
  load: SellingLoad
): Promise<{ check: SellingCheck; context: SellingContext } | null> {
  try {
    const context = await readContext(load, true);
    return { check: sellingGates(load.draft, context), context };
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Could not read selling status',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return null;
  }
}

async function readContext(
  load: SellingLoad,
  hasSelling: boolean
): Promise<SellingContext> {
  const { db, workspaceId, site, sources } = load;
  const base: SellingContext = {
    workspaceId,
    paid: load.paid,
    open: false,
    seller: null,
    holder: false,
    terms: { current: false, reason: 'not-accepted', version: null },
    termsAgreed: null,
    confirmations: {},
    items: {},
    policies: { terms: false, refund: false, privacy: false },
    contact: false,
    prices: load.prices,
  };
  if (!hasSelling) return base;

  const sections = sellingSections(load.draft);
  const itemIds = [
    ...new Set(
      sections.flatMap((section) => {
        const ref = cleanSellRef(section.sell);
        return ref && sellKind(ref) === 'item'
          ? [(ref as ItemSell).itemId]
          : [];
      })
    ),
  ];
  const records = sellingRecords(db, workspaceId);
  const [killSwitchOn, consents, latest, seller, items, versions] =
    await Promise.all([
      readKillSwitch(db),
      records.consents(site.id),
      Promise.all(
        sections.map((section) =>
          records.latestConfirmation(site.id, section.blockId)
        )
      ),
      sources.seller(workspaceId),
      Promise.all(itemIds.map((id) => sources.item(id))),
      sources.termsVersions(),
    ]);
  // What each product gives buyers (#357), read as its seller: only for
  // the page's own items, since another seller's is sell-kind anyway.
  // Something shipped (#349) gives the buyer the thing itself, so it has no
  // files or messages to read; its shipping is read instead.
  const ships = items.some((item) => isShipped(item?.typeKey));
  const [contents, shipping] = await Promise.all([
    Promise.all(
      items.map((item) =>
        item &&
        item.seller.type === 'workspace' &&
        item.seller.id === workspaceId &&
        !isShipped(item.typeKey)
          ? sources.contents(workspaceId, item.id)
          : null
      )
    ),
    ships ? sources.shipping(workspaceId) : undefined,
  ]);
  // A call with no link or place of its own can still get one from the
  // creator's setting for all calls (#265), asked only when it matters.
  const placeless = (item: LiveItem | null, at: number) =>
    item?.typeKey === CALL_TYPE &&
    contents[at] &&
    item.variants.some((variant) => contents[at]?.[variant.id] !== true);
  const linked = items.some(placeless)
    ? await sources.callLinks(workspaceId)
    : false;
  const withContents = items.map((item, at) => {
    const given = contents[at];
    if (!item || !given) return item;
    return {
      ...item,
      variants: item.variants.map((variant) => ({
        ...variant,
        ready:
          given[variant.id] === true || (linked && item.typeKey === CALL_TYPE),
      })),
    };
  });
  const accepted = consents.filter((one) => one.kind === 'seller-terms');
  // Dev only: SELLING_SKIP_AGREEMENTS counts the terms, the holder and the
  // policies as done (switches.ts). Production never skips.
  const skipped = agreementsSkipped(load.env);
  const agreed = pageTermsCurrent(accepted, versions, load.now);
  const terms: typeof agreed =
    skipped && !agreed.current
      ? { current: true, version: agreed.version ?? 'dev-skipped' }
      : agreed;
  // The acceptance that holds: the newest of the version in effect.
  const holding = terms.current
    ? accepted.filter((one) => one.version === terms.version).at(-1)
    : undefined;
  return {
    ...base,
    open: sellingOpen(site, { env: load.env, killSwitchOn }),
    seller,
    holder:
      skipped ||
      Boolean(site.sellingHolder && load.members.has(site.sellingHolder)),
    terms,
    termsAgreed: holding
      ? { version: holding.version, at: holding.acceptedAt }
      : null,
    // Every card key of each press, pay what you want's included (#357).
    confirmations: Object.fromEntries(
      latest.flatMap((one) => (one ? [[one.blockId, pressedCard(one)]] : []))
    ),
    items: Object.fromEntries(itemIds.map((id, at) => [id, withContents[at]])),
    policies: {
      ...(skipped
        ? { terms: true, refund: true, privacy: true }
        : sellingPolicies(load.legal, load.policies)),
      // Never skipped: the buy page itself shows it, and takes no order for
      // something shipped without one (sites/src/buy.ts).
      ...(ships ? { shipping: hasShippingPolicy(load.policies) } : {}),
    },
    ...(ships ? { shipping } : {}),
    // Never skipped: buyers always need a way to reach the seller.
    contact: readSellerContact(load.legal) !== null,
  };
}

export interface TermsChangeLoad {
  db: D1Database;
  workspaceId: string;
  site: { id: string; liveVersion: number | null };
  /**
   * Reads the draft, to name each live section as the editor does. Asked
   * only when there is something to agree to.
   */
  draft: () => Promise<DraftLike | null>;
  sources: Pick<SellingSources, 'feeRule' | 'termsVersions'>;
  /** The deploy's settings: STRIPE_FEE_ESTIMATE. */
  env: Readonly<Record<string, string | undefined>>;
  now?: Date;
}

/**
 * The Home card for a new Seller terms or fee version (#198), or null when
 * the page has nothing to agree to. A page that never agreed to the Seller
 * terms (every page of free sections among them) reads only its own
 * records and asks Buildbase nothing (rule 14). Buildbase not answering
 * the fee leaves the amounts out; Agree reads it again and fails closed.
 */
export async function loadTermsChange(
  load: TermsChangeLoad
): Promise<TermsChangeCard | null> {
  const { db, workspaceId, site, sources } = load;
  const now = load.now ?? new Date();
  const records = sellingRecords(db, workspaceId);
  const acceptances = (await records.consents(site.id)).filter(
    (one) => one.kind === 'seller-terms'
  );
  if (!acceptances.length) return null;
  const versions = await sources.termsVersions();
  const asked = { acceptances, versions, now } as const;
  // Nothing to agree to: stop before asking Buildbase anything.
  if (!termsChangeCard({ ...asked, live: null, estimate: null, sales: [] }))
    return null;
  const [draft, pinned, live] = await Promise.all([
    load.draft(),
    site.liveVersion === null
      ? []
      : records.pinnedSales(site.id, site.liveVersion),
    sources
      .feeRule(workspaceId)
      .then(async (rule) => ({ rule, hash: await feeRuleHash(rule) }))
      .catch((error: unknown) => {
        console.error(
          JSON.stringify({
            message: 'Could not read the fee',
            error: error instanceof Error ? error.message : 'unknown',
          })
        );
        return null;
      }),
  ]);
  const types = new Map(
    (draft?.pages ?? []).flatMap((page) =>
      page.blocks.map((block) => [block.id, block.type] as const)
    )
  );
  return termsChangeCard({
    ...asked,
    live,
    estimate: stripeEstimateFor(load.env.STRIPE_FEE_ESTIMATE),
    sales: pinned.map((sale) => ({
      blockId: sale.blockId,
      section: sectionName(types.get(sale.blockId) ?? 'featured-pack'),
      amount: sale.amount,
      currency: sale.currency,
    })),
  });
}
