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
import { type AgreementVersion, pageTermsCurrent } from './selling/current.ts';
import { SELLER_TERMS_VERSIONS } from './selling/decisions.ts';
import {
  type DraftLike,
  type LiveItem,
  type PacksOwned,
  packSections,
  type SellingCheck,
  type SellingContext,
  sellingGates,
  sellingSections,
} from './selling/gates.ts';
import { sellingRecords } from './selling/records.ts';
import {
  readKillSwitch,
  type SellingEnv,
  sellingOpen,
} from './selling/switches.ts';

/** The page's seller, as the checks need it. */
export interface SellerState {
  canSell: boolean;
  /** Stripe has payouts off while the seller can still sell: a warning. */
  payoutsPaused: boolean;
}

/** Where the context's outside facts come from: Buildbase, and two seams. */
export interface SellingSources {
  /** The page's seller (workspaces.selling.list); null before it sells. */
  seller(workspaceId: string): Promise<SellerState | null>;
  /** An item as a buyer sees it (items.get); null when it's gone. */
  item(itemId: string): Promise<LiveItem | null>;
  /**
   * The section packs the page owns. The seam the section packs work
   * (#196) fills with ownedPacks(entitlement) from getSite; until then no
   * pack is sold, so a page owns none.
   */
  packs(): PacksOwned | Promise<PacksOwned>;
  /** The Seller terms versions published (#187 reads them for Start selling). */
  termsVersions():
    readonly AgreementVersion[] | Promise<readonly AgreementVersion[]>;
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
  return {
    canSell,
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
    typeKey: typeof body.typeKey === 'string' ? body.typeKey : '',
    seller: { type: String(subject.type ?? ''), id: String(subject.id ?? '') },
    variants: variants.filter(isRecord).map((variant) => ({
      id: String(variant.id ?? ''),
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
    })),
  };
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
}): Pick<SellingSources, 'seller' | 'item'> {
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
  };
}

/** The packs seam's answer until section packs are sold: none owned. */
export const NO_PACKS_SOLD: PacksOwned = { known: true, owned: [] };

/** The sources for a dashboard page or an agent tool, by its session. */
export function sellingSources(
  config: { serverUrl: string; sessionId: string | null | undefined },
  overrides: Partial<SellingSources> = {}
): SellingSources {
  return {
    ...buildbaseSelling(config),
    packs: () => NO_PACKS_SOLD,
    termsVersions: () => SELLER_TERMS_VERSIONS,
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
  const packs = packSections(load.draft);
  if (!selling.length && !packs.length)
    return { check: { state: 'free' }, context: null };
  try {
    const context = await readContext(
      load,
      selling.length > 0,
      packs.length > 0
    );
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
    const context = await readContext(
      load,
      true,
      packSections(load.draft).length > 0
    );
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
  hasSelling: boolean,
  hasPacks: boolean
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
    packs: hasPacks ? await sources.packs() : NO_PACKS_SOLD,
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
  const accepted = consents.filter((one) => one.kind === 'seller-terms').at(-1);
  const terms = pageTermsCurrent(
    accepted
      ? { version: accepted.version, textHash: accepted.textHash }
      : null,
    versions,
    load.now
  );
  return {
    ...base,
    open: sellingOpen(site, { env: load.env, killSwitchOn }),
    seller,
    holder: Boolean(site.sellingHolder && load.members.has(site.sellingHolder)),
    terms,
    termsAgreed:
      terms.current && accepted
        ? { version: accepted.version, at: accepted.acceptedAt }
        : null,
    confirmations: Object.fromEntries(
      latest.flatMap((one) =>
        one
          ? [
              [
                one.blockId,
                {
                  id: one.id,
                  confirmedAt: one.confirmedAt,
                  itemId: one.itemId,
                  variantId: one.variantId,
                  priceId: one.priceId,
                  amount: one.amount,
                  currency: one.currency,
                  typeKey: one.typeKey,
                },
              ],
            ]
          : []
      )
    ),
    items: Object.fromEntries(itemIds.map((id, at) => [id, items[at]])),
    policies: sellingPolicies(load.legal, load.policies),
  };
}
