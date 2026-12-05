/*
 * The publish checks for a page that sells (#192, plan D9): one list, with
 * stable codes, that the editor's Publish sheet, the publish screen, the
 * `publishSite` server action and the agent's `publish_site` tool all run,
 * so a page can't go live by another route. levuche-selling "Publish
 * gates" says what each code blocks on.
 *
 * Pure: `sellingGates(draft, context)` only compares. What it compares
 * against, the selling context, is read on the server by
 * `loadSellingContext` (src/lib/selling.ts), the only code that asks
 * Buildbase about selling, and handed to the editor as plain data, so the
 * sheet runs the same checks on the sections as they are now.
 *
 * Free sections go ahead (levuche-selling rule 14): a draft with no
 * selling section and no section from a pack is `free`, and nothing here
 * or in the loader runs for it.
 */
import {
  blockInfo,
  cleanSellRef,
  isPaidPack,
  sellKind,
  type ItemSell,
} from '@levuche/ui';
import { formatPrice } from '../billing.ts';
import { packOnSale } from '../packs.ts';
import { PACK_NAMES, type PaidPack, sectionName } from '../section-menu.ts';
import {
  CREATOR_SELLING_WORDS,
  SECTION_PACK_WORDS,
  SELLING_GATES,
  type SellingGateCode,
} from '../selling-copy.ts';
import { cardCurrent, type SaleCard, type TermsState } from './current.ts';

/** A section of the draft, as saved. */
export interface DraftBlock {
  id: string;
  type: string;
  props: unknown;
}

/** The draft's pages, or the editor's one page as `{ pages: [{ blocks }] }`. */
export interface DraftLike {
  pages: readonly { blocks: readonly DraftBlock[] }[];
  /**
   * The pack sections the page keeps without owning their pack (#197,
   * `pack_grants`): players that were live before packs went on sale.
   * siteStore.draft gives them; left out, none is kept.
   */
  kept?: readonly string[];
}

/** A section that sells: it has a `sell` ref, or it's a selling section. */
export interface SellingSection {
  blockId: string;
  type: string;
  /** Its name in the editor, as a Needs a fix line names it. */
  label: string;
  /** The `sell` ref as saved, unchecked; undefined before Put on sale. */
  sell: unknown;
}

/** A section from one of Levuche's paid section packs. */
export interface PackSection {
  blockId: string;
  type: string;
  label: string;
  pack: PaidPack;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const blocksOf = (draft: DraftLike) =>
  draft.pages.flatMap((page) => page.blocks);

/** A section's `sell` ref as saved, or undefined when it has none. */
export function sellOf(props: unknown): unknown {
  if (!isRecord(props)) return undefined;
  return props.sell === null ? undefined : props.sell;
}

/** The draft's selling sections, in page order. */
export function sellingSections(draft: DraftLike): SellingSection[] {
  return blocksOf(draft)
    .filter(
      (block) =>
        sellOf(block.props) !== undefined ||
        blockInfo(block.type)?.group === 'selling'
    )
    .map((block) => ({
      blockId: block.id,
      type: block.type,
      label: sectionName(block.type),
      sell: sellOf(block.props),
    }));
}

/**
 * The draft's sections from paid packs, in page order, leaving out the
 * ones the page keeps from before packs (`draft.kept`, levuche-selling
 * rule 15): a copy of a kept player is a new section, so it isn't kept.
 */
export function packSections(draft: DraftLike): PackSection[] {
  const kept = new Set(draft.kept ?? []);
  return blocksOf(draft).flatMap((block) => {
    const pack = blockInfo(block.type)?.pack;
    if (!pack || !isPaidPack(pack) || kept.has(block.id)) return [];
    return [
      {
        blockId: block.id,
        type: block.type,
        label: sectionName(block.type),
        pack: pack as PaidPack,
      },
    ];
  });
}

/**
 * Whether the draft needs the selling checks at all. False for a page of
 * free sections: then nothing is loaded, shown or asked of Buildbase.
 */
export const needsSellingCheck = (draft: DraftLike) =>
  sellingSections(draft).length > 0 || packSections(draft).length > 0;

/** One price of a live item, as Buildbase sells it now. */
export interface LivePrice {
  id: string;
  currency: string;
  /** Minor units; null for a free or pay-what-you-want price. */
  amount: number | null;
}

/** A Buildbase item as the checks need it (items.get, trimmed). */
export interface LiveItem {
  id: string;
  title: string;
  typeKey: string;
  /** Who sells it: a page's seller is its workspace (D3). */
  seller: { type: string; id: string };
  variants: { id: string; prices: LivePrice[] }[];
}

/** A section's latest Put on sale press (sale_confirmations). */
export interface ConfirmedSale extends SaleCard {
  id: string;
  confirmedAt: string;
}

/**
 * The section packs the page owns, as the packs code reads them from the
 * workspace's entitlement (strictAbsent); `known: false` fails closed.
 */
export type PacksOwned =
  { known: true; owned: readonly string[] } | { known: false };

/**
 * What the checks compare the draft with: plain data, so the server hands
 * it to the editor as it is. Built by loadSellingContext.
 */
export interface SellingContext {
  workspaceId: string;
  /** The page is bought (#19). */
  paid: boolean;
  /** sellingOpen(site): the deploy, the kill switch and the pilot. */
  open: boolean;
  /** The page's seller in Buildbase, null before it starts selling. */
  seller: { canSell: boolean; payoutsPaused: boolean } | null;
  /** The account holder (D3) is recorded and still a member of the page. */
  holder: boolean;
  /** The page's Seller terms, by pageTermsCurrent. */
  terms: TermsState;
  /** The acceptance in effect, for the summary's terms line. */
  termsAgreed: { version: string; at: string } | null;
  /** Each selling section's latest Put on sale press, by section id. */
  confirmations: Readonly<Record<string, ConfirmedSale>>;
  /**
   * The items the sections sell, by item id: null when Buildbase says it's
   * gone. An item missing here wasn't read (a section added since), so the
   * check can't answer.
   */
  items: Readonly<Record<string, LiveItem | null>>;
  /** The policies a selling page needs, linked or written and published. */
  policies: { terms: boolean; refund: boolean; privacy: boolean };
  packs: PacksOwned;
  /** Prices in words for the fix buttons, when the caller knows them. */
  prices?: { page?: string | null; packs?: Partial<Record<string, string>> };
}

/** One Needs a fix line. */
export interface SellingGate {
  code: SellingGateCode;
  /** The section to open, or null for the page as a whole. */
  blockId: string | null;
  /** The section's name, for the lines that name one. */
  section: string | null;
  /** price-changed: the price now, in words. */
  newPrice?: string;
  /** pack-missing: the pack the section is in. */
  pack?: PaidPack;
}

/** A row of "Selling on this page": a section that's clear to go on sale. */
export interface SaleRow {
  blockId: string;
  section: string;
  product: string;
  /** The confirmed price, in words. */
  price: string;
  amount: number;
  currency: string;
  /** The Put on sale press publishing pins to the new version. */
  confirmationId: string;
}

export type SellingCheck =
  /** No selling and no pack sections: publish exactly as before. */
  | { state: 'free' }
  /** Buildbase couldn't answer, or a section is newer than the check. */
  | { state: 'cant-check' }
  | {
      state: 'checked';
      gates: SellingGate[];
      /** Payouts paused: a warning only, Publish stays on. */
      payoutsPaused: boolean;
      /** One row per selling section that's clear, in page order. */
      sales: SaleRow[];
      termsAgreed: { version: string; at: string } | null;
    };

const priceWords = (price: LivePrice) =>
  formatPrice({ amount: price.amount ?? 0, currency: price.currency });

type SectionAnswer =
  | { gate: Pick<SellingGate, 'code' | 'newPrice'> }
  | { sale: Omit<SaleRow, 'blockId' | 'section'> }
  | 'cant-check';

/** One selling section against what Buildbase and the records say now. */
function checkSection(
  section: SellingSection,
  context: SellingContext
): SectionAnswer {
  if (section.sell === undefined)
    return { gate: { code: 'section-unconfirmed' } };
  const ref = cleanSellRef(section.sell);
  if (!ref || sellKind(ref) !== 'item') return { gate: { code: 'sell-kind' } };
  const { itemId, variantId, priceId } = ref as ItemSell;
  if (!Object.hasOwn(context.items, itemId)) return 'cant-check';
  const item = context.items[itemId];
  if (!item) return { gate: { code: 'product-gone' } };
  if (
    item.seller.type !== 'workspace' ||
    item.seller.id !== context.workspaceId
  )
    return { gate: { code: 'sell-kind' } };
  const variant = item.variants.find((one) => one.id === variantId);
  if (!variant) return { gate: { code: 'product-gone' } };
  const confirmed = context.confirmations[section.blockId];
  const sameProduct =
    confirmed?.itemId === itemId &&
    confirmed.variantId === variantId &&
    confirmed.typeKey === item.typeKey;
  const price = variant.prices.find((one) => one.id === priceId);
  if (!price) {
    // Buildbase retires a price when it changes: the variant sells at
    // another one now.
    const now = variant.prices[0];
    if (!now) return { gate: { code: 'product-gone' } };
    return sameProduct
      ? { gate: { code: 'price-changed', newPrice: priceWords(now) } }
      : { gate: { code: 'section-unconfirmed' } };
  }
  const card: SaleCard = {
    itemId,
    variantId,
    priceId,
    amount: price.amount ?? 0,
    currency: price.currency,
    typeKey: item.typeKey,
  };
  if (!confirmed) return { gate: { code: 'section-unconfirmed' } };
  if (cardCurrent(confirmed, card))
    return {
      sale: {
        product: item.title,
        price: priceWords(price),
        amount: card.amount,
        currency: card.currency.toLowerCase(),
        confirmationId: confirmed.id,
      },
    };
  return sameProduct
    ? { gate: { code: 'price-changed', newPrice: priceWords(price) } }
    : { gate: { code: 'section-unconfirmed' } };
}

const order = (code: SellingGateCode) => SELLING_GATES.indexOf(code);

/**
 * The publish checks (levuche-selling "Publish gates"): every code that
 * blocks, page-wide ones once, the others once per section, in the gate
 * table's order. A null context, or one that hasn't read a section's
 * item, can't answer: that fails closed.
 */
export function sellingGates(
  draft: DraftLike,
  context: SellingContext | null
): SellingCheck {
  const selling = sellingSections(draft);
  const packs = packSections(draft);
  if (!selling.length && !packs.length) return { state: 'free' };
  if (!context) return { state: 'cant-check' };
  if (packs.length && !context.packs.known) return { state: 'cant-check' };

  const gates: SellingGate[] = [];
  const sales: SaleRow[] = [];
  const page = (code: SellingGateCode, blockId: string | null = null) =>
    gates.push({ code, blockId, section: null });

  if (selling.length) {
    if (!context.paid) page('page-not-paid');
    // Its fix opens the first selling section, to take it off the page.
    if (!context.open) page('selling-off', selling[0].blockId);
    if (!context.seller?.canSell) page('seller-not-ready');
    // Only once selling was set up: before, seller-not-ready says it all.
    else if (!context.holder) page('holder-missing');
    if (!context.terms.current) page('terms-stale');
    const { terms, refund, privacy } = context.policies;
    if (!terms || !refund || !privacy) page('policies-missing');
    for (const section of selling) {
      const answer = checkSection(section, context);
      if (answer === 'cant-check') return { state: 'cant-check' };
      if ('gate' in answer)
        gates.push({
          ...answer.gate,
          blockId: section.blockId,
          section: section.label,
        });
      else
        sales.push({
          blockId: section.blockId,
          section: section.label,
          ...answer.sale,
        });
    }
  }

  if (context.packs.known) {
    const owned = new Set(context.packs.owned);
    for (const section of packs)
      if (!owned.has(section.pack))
        gates.push({
          code: 'pack-missing',
          blockId: section.blockId,
          section: section.label,
          pack: section.pack,
        });
  }

  return {
    state: 'checked',
    // Stable: page-wide lines first within a code, then sections in order.
    gates: gates
      .map((gate, at) => ({ gate, at }))
      .sort((a, b) => order(a.gate.code) - order(b.gate.code) || a.at - b.at)
      .map(({ gate }) => gate),
    payoutsPaused: Boolean(
      selling.length && context.seller?.canSell && context.seller.payoutsPaused
    ),
    sales,
    termsAgreed: selling.length ? context.termsAgreed : null,
  };
}

/**
 * The packs a page owns as the checks take them, from the packs the editor
 * shows (packsShown): not known when they couldn't be read.
 */
export function packsOwnedOf(
  shown: readonly { pack: PaidPack; owned: boolean | null }[]
): PacksOwned {
  if (!shown.length || shown.some((one) => one.owned === null))
    return { known: false };
  return {
    known: true,
    owned: shown.flatMap((one) => (one.owned ? [one.pack] : [])),
  };
}

/**
 * What the checks compare a page with when it has pack sections and no
 * selling section (#197): only the packs it owns matter then, which the
 * app already knows, so nothing more is read. The editor uses it for a
 * pack section added since the page loaded. Never for a page that sells.
 */
export function packsContext(
  workspaceId: string,
  packs: PacksOwned,
  prices?: SellingContext['prices']
): SellingContext {
  return {
    workspaceId,
    paid: false,
    open: false,
    seller: null,
    holder: false,
    terms: { current: false, reason: 'not-accepted', version: null },
    termsAgreed: null,
    confirmations: {},
    items: {},
    policies: { terms: false, refund: false, privacy: false },
    packs,
    prices,
  };
}

/**
 * The draft's pack sections that can't go live yet, by section id, with
 * their pack: for "Goes live once the [Pack] pack is bought" in the
 * editor. Every one when the packs owned aren't known.
 */
export function packsHeldBack(
  draft: DraftLike,
  packs: PacksOwned
): Map<string, PaidPack> {
  const owned = new Set(packs.known ? packs.owned : []);
  return new Map(
    packSections(draft)
      .filter((section) => !owned.has(section.pack))
      .map((section) => [section.blockId, section.pack])
  );
}

/** Where each fix button goes, under a page's address in the app. */
export function sellingPaths(workspaceId: string) {
  const at = `/sites/${workspaceId}`;
  return {
    /** The publish screen's buy box (#19). */
    buy: `${at}/publish#buy`,
    /** Start selling (#187): set up, agree to the Seller terms. */
    startSelling: `${at}/selling`,
    /** Settings > Selling (#187): the seller's status and payouts. */
    sellingSettings: `${at}/settings?open=selling#selling`,
    policies: `${at}/settings?open=policies#policies`,
    /** Settings > Section packs (#196). */
    packs: `${at}/settings?open=packs#packs`,
    /** The section in the editor: its sale card (#189) is in its settings. */
    section: (blockId: string) => `${at}/edit?block=${blockId}`,
  };
}

/** A pack's name as the Needs a fix line writes it: "Growth". */
export const packWord = (pack: PaidPack) =>
  PACK_NAMES[pack].replace(/ pack$/, '');

/** A gate as the creator reads it: the line, its one fix button, where it goes. */
export interface GateLine {
  code: SellingGateCode;
  line: string;
  fix: string;
  href: string;
  /** The fix opens a section of the page (the editor does it in place). */
  blockId: string | null;
  /**
   * pack-missing: the other fix, taking the section off the page ("Remove
   * the section"). When the pack isn't on sale it's the only one, and
   * `fix` says the same.
   */
  remove?: { label: string; blockId: string };
}

/** The words and the fix for one gate, from selling-copy.ts. */
export function gateLine(
  gate: SellingGate,
  context: Pick<SellingContext, 'workspaceId' | 'prices'>
): GateLine {
  const paths = sellingPaths(context.workspaceId);
  const section = gate.section ?? '';
  const opens = (fix: string) => ({
    fix,
    href: gate.blockId ? paths.section(gate.blockId) : paths.startSelling,
    blockId: gate.blockId,
  });
  if (gate.code === 'pack-missing') {
    const words = SECTION_PACK_WORDS.needsAFix['pack-missing'];
    const pack = gate.pack ? packWord(gate.pack) : '';
    const remove = gate.blockId
      ? { label: words.remove, blockId: gate.blockId }
      : undefined;
    // Media and Feeds aren't sold yet: taking the section off is the fix.
    if (gate.pack && !packOnSale(gate.pack))
      return {
        code: gate.code,
        line: words.lineNotOnSale(section, pack),
        fix: words.remove,
        href: gate.blockId ? paths.section(gate.blockId) : paths.packs,
        blockId: null,
        remove,
      };
    const price = gate.pack ? context.prices?.packs?.[gate.pack] : undefined;
    return {
      code: gate.code,
      line: words.line(section, pack),
      fix: price ? words.fix(pack, price) : words.fixNoPrice(pack),
      href: paths.packs,
      blockId: null,
      remove,
    };
  }
  const words = CREATOR_SELLING_WORDS.publish.needsAFix[gate.code];
  const line = words.line(section, gate.newPrice ?? '');
  const to = (href: string, fix: string) => ({
    code: gate.code,
    line,
    fix,
    href,
    blockId: null,
  });
  switch (gate.code) {
    case 'page-not-paid': {
      const price = context.prices?.page;
      return to(
        paths.buy,
        price
          ? (words.fix?.(price) ?? CREATOR_SELLING_WORDS.publish.buyPage)
          : CREATOR_SELLING_WORDS.publish.buyPage
      );
    }
    case 'seller-not-ready':
    case 'holder-missing':
    case 'terms-stale':
      return to(paths.startSelling, words.fix?.() ?? '');
    case 'policies-missing':
      return to(paths.policies, words.fix?.() ?? '');
    default:
      // selling-off and every section's line open the section.
      return { code: gate.code, line, ...opens(words.fix?.() ?? '') };
  }
}

/**
 * Why the server refuses a publish, as the publish screen's `?done=`
 * outcome (`selling-<code>` for the first line), or null when it may go.
 */
export function sellingRefusal(check: SellingCheck): string | null {
  if (check.state === 'free') return null;
  if (check.state === 'cant-check') return 'selling-cant-check';
  return check.gates.length ? `selling-${check.gates[0].code}` : null;
}

/**
 * What the publish screen says after publishSite refused for selling
 * (`?done=selling-…`), or null for any other outcome. The Needs a fix list
 * under it shows each line.
 */
export function sellingRefusalWords(done: string | undefined): string | null {
  if (!done?.startsWith('selling-')) return null;
  const words = CREATOR_SELLING_WORDS.publish;
  if (done === 'selling-cant-check')
    return `${words.cantCheck.line}. ${words.cantCheck.nothingPublished}`;
  if (done === 'selling-changed') return words.changed;
  return words.refused;
}

/**
 * The Put on sale presses a publish pins to the new version, sorted, as
 * the form's `sellingSeen` carries them: the server publishes only when
 * they're still what the creator was shown.
 */
export const salesSeen = (check: SellingCheck) =>
  check.state === 'checked'
    ? check.sales
        .map((sale) => sale.confirmationId)
        .sort()
        .join(',')
    : '';

/** "2 Dec 2026", as the app writes dates. */
export const dayWords = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
