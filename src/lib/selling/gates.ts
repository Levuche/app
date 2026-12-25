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
import {
  KEPT_FREE,
  PACK_NAMES,
  type PaidPack,
  sectionName,
} from '../section-menu.ts';
import {
  CREATOR_SELLING_WORDS,
  SECTION_PACK_WORDS,
  SELLING_GATES,
  type SellingGateCode,
} from '../selling-copy.ts';
import { isEditorBlock, type ProductBlockType } from '../blocks.ts';
import { BOOKING_CARD, type CallTimes, lengthWords } from './calls.ts';
import {
  cardCurrent,
  onlyLengthChanged,
  onlyServiceChanged,
  type SaleCard,
  type TermsState,
} from './current.ts';
import {
  cardFor,
  livePriceWords,
  priceTerms,
  priceWords as cardWords,
} from './price-terms.ts';
import {
  pickRefusal,
  SECTION_ITEM_TYPES,
  SECTION_PRICE_MODES,
} from './products.ts';
import { SERVICE_TYPE, type ServiceTerms } from './services.ts';
import { productPriceWords } from './service-words.ts';
import {
  isShipped,
  type ShippedFacts,
  type Shipping,
  shippingCheck,
} from './shipped.ts';
import { presetAmounts, presetsFit, TIP_JAR } from './tips.ts';
import { sellingTabPath } from './tabs.ts';

/** A section of the draft, as saved. */
export interface DraftBlock {
  id: string;
  type: string;
  props: unknown;
}

/** The draft's pages, or the editor's one page as `{ pages: [{ blocks }] }`. */
export interface DraftLike {
  pages: readonly { blocks: readonly DraftBlock[] }[];
}

/** A section that sells: it has a `sell` ref, or it's a selling section. */
export interface SellingSection {
  blockId: string;
  type: string;
  /** Its name in the editor, as a Needs a fix line names it. */
  label: string;
  /** The `sell` ref as saved, unchecked; undefined before Put on sale. */
  sell: unknown;
  /** Its settings as saved, for checks on them (a tip jar's amounts). */
  props: unknown;
}

/** A section from one of Levuche's paid section packs. */
export interface PackSection {
  blockId: string;
  type: string;
  label: string;
  pack: PaidPack;
}

/** The players a pasted link adds, free for now (section-menu.ts). */
export { KEPT_FREE };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const blocksOf = (draft: DraftLike) =>
  draft.pages.flatMap((page) => page.blocks);

/** A section's `sell` ref as saved, or undefined when it has none. */
export function sellOf(props: unknown): unknown {
  if (!isRecord(props)) return undefined;
  return props.sell === null ? undefined : props.sell;
}

/**
 * The draft's selling sections, in page order: any with a `sell` ref, ui's
 * selling group but the free sections in it that only link elsewhere (Top
 * picks, offered to every page), and the sections that sell an item type (the Tip jar,
 * #361, is in ui's offers group). A Booking section counts only with a
 * product (#369): without one it is a card with a link.
 */
export function sellingSections(draft: DraftLike): SellingSection[] {
  return blocksOf(draft)
    .filter(
      (block) =>
        sellOf(block.props) !== undefined ||
        (blockInfo(block.type)?.group === 'selling' &&
          !isEditorBlock(block.type)) ||
        // A Free download is in ui's offers group (#365). A Booking section
        // with no product is a plain link, free as before (#369).
        (Object.hasOwn(SECTION_ITEM_TYPES, block.type) &&
          block.type !== BOOKING_CARD)
    )
    .map((block) => ({
      blockId: block.id,
      type: block.type,
      label: sectionName(block.type),
      sell: sellOf(block.props),
      props: block.props,
    }));
}

/** The draft's sections from paid packs (KEPT_FREE aside), in page order. */
export function packSections(draft: DraftLike): PackSection[] {
  return blocksOf(draft).flatMap((block) => {
    const pack = blockInfo(block.type)?.pack;
    if (!pack || !isPaidPack(pack) || KEPT_FREE.has(block.type)) return [];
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
  /**
   * Buildbase's mode when it isn't a fixed price (#357): 'pwyw' with its
   * minimum, suggested amount and maximum (null when not given), or
   * 'free'. Left out for a fixed price.
   */
  mode?: 'pwyw' | 'free';
  minimum?: number | null;
  suggested?: number | null;
  maximum?: number | null;
}

/** A Buildbase item as the checks need it (items.get, trimmed). */
export interface LiveItem {
  id: string;
  title: string;
  /** The seller's short line about it (#1038); left out when there is none. */
  summary?: string;
  typeKey: string;
  /** Who sells it: a page's seller is its workspace (D3). */
  seller: { type: string; id: string };
  /**
   * The countries the item sells to, when Buildbase limits it; empty or
   * left out when it doesn't. A free item can't have them (#365,
   * decision 7): Buildbase refuses such a claim, so free-countries.
   */
  buyerCountries?: readonly string[];
  /** Something shipped (#349): where it goes; left out for anything else. */
  ships?: ShippedFacts;
  /** A call's times (#369): its length, zone and rules; none otherwise. */
  call?: CallTimes | null;
  /**
   * Custom work (#348): its packages, deposit, delivery time and
   * questions; null when a page can't sell it as it is. Left out for any
   * other type.
   */
  service?: ServiceTerms | null;
  variants: {
    id: string;
    prices: LivePrice[];
    /** Something shipped: one unit's weight in grams, when it has one. */
    grams?: number;
    /** Something shipped: how many are left; left out when not counted. */
    left?: number;
    /** A call's slots in a row for one booking, when it isn't one. */
    bookingSlots?: number;
    /**
     * The variant gives buyers something now: a published file, a link, a
     * message, a key or another benefit (selling.ts readContents). false
     * holds it back with product-empty; left out where it wasn't read (the
     * product picker), which the publish checks never are.
     */
    ready?: boolean;
  }[];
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
  /**
   * The policies a selling page needs, linked or written and published.
   * `shipping`, only for a page selling something it ships (#349): its
   * Shipping and returns policy, written in Levuche.
   */
  policies: {
    terms: boolean;
    refund: boolean;
    privacy: boolean;
    shipping?: boolean;
  };
  /**
   * What a page selling something it ships can send it with (#349): null
   * when it has no shipping set up. Left out when nothing on it ships.
   */
  shipping?: Shipping | null;
  /** The draft has an email buyers can write to (readSellerContact). */
  contact: boolean;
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
  /** policies-missing on a page that ships what it sells (#349). */
  ships?: true;
  /** length-changed: a call's length now, in words (#369). */
  newLength?: string;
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
  livePriceWords(price, CREATOR_SELLING_WORDS.price);

type SectionAnswer =
  | { gate: Pick<SellingGate, 'code' | 'newPrice' | 'newLength'> }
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
  // Each section sells its own kinds of product: a Booking section only a
  // call with times to book, never a download (#369, B-S4).
  if (
    Object.hasOwn(SECTION_ITEM_TYPES, section.type) &&
    !SECTION_ITEM_TYPES[section.type as ProductBlockType].includes(item.typeKey)
  )
    return { gate: { code: 'sell-kind' } };
  if (section.type === BOOKING_CARD && !item.call)
    return { gate: { code: 'sell-kind' } };
  // Buyers must be able to pick a package, answer and know when it's due,
  // and the creator to mark it delivered (each package's `ready`).
  if (
    item.typeKey === SERVICE_TYPE &&
    (!item.service || item.variants.some((one) => one.ready === false))
  )
    return { gate: { code: 'service-setup' } };
  const variant = item.variants.find((one) => one.id === variantId);
  if (!variant) return { gate: { code: 'product-gone' } };
  // A download with no published file, link, key or message: buyers
  // would pay for nothing (#357).
  // A call with no meeting link or place: buyers would pay and not know
  // where to go (#369).
  if (variant.ready === false)
    return {
      gate: {
        code: section.type === BOOKING_CARD ? 'call-place' : 'product-empty',
      },
    };
  // The prices the section sells: a paid section never sells a free
  // price, and a Free download only a free one (#365).
  const modes = Object.hasOwn(SECTION_PRICE_MODES, section.type)
    ? SECTION_PRICE_MODES[section.type as keyof typeof SECTION_PRICE_MODES]
    : (['fixed', 'pwyw'] as const);
  // A free item limited to some countries: Buildbase refuses its claims.
  if (pickRefusal(item, modes)) return { gate: { code: 'free-countries' } };
  // A tip jar's amounts must all fit the price it sells at (#361): a
  // preset outside the least and most would lead to a refused buy page.
  // A price that can no longer be sold is the price check's to name.
  const live = variant.prices.find((one) => one.id === priceId);
  const liveTerms = live ? priceTerms(live) : null;
  if (
    section.type === TIP_JAR &&
    liveTerms &&
    !presetsFit(presetAmounts(section.props), liveTerms)
  )
    return { gate: { code: 'tip-amounts' } };
  const confirmed = context.confirmations[section.blockId];
  const sameProduct =
    confirmed?.itemId === itemId &&
    confirmed.variantId === variantId &&
    confirmed.typeKey === item.typeKey;
  const price = variant.prices.find((one) => one.id === priceId);
  const shipped = isShipped(item.typeKey);
  // Something shipped with no way to send it (#349): Buildbase would
  // refuse the checkout, or ship it for nothing.
  if (shipped) {
    if (context.shipping === undefined) return 'cant-check';
    if (
      !context.shipping ||
      'problem' in
        shippingCheck(
          context.shipping,
          item,
          (price ?? variant.prices[0])?.currency ?? ''
        )
    )
      return { gate: { code: 'shipping-missing' } };
  }
  if (!price) {
    // Buildbase retires a price when it changes: the variant sells at
    // another one now.
    const now = variant.prices[0];
    if (!now) return { gate: { code: 'product-gone' } };
    if (sameProduct && shipped) return { gate: { code: 'choices-changed' } };
    return sameProduct
      ? { gate: { code: 'price-changed', newPrice: priceWords(now) } }
      : { gate: { code: 'section-unconfirmed' } };
  }
  // A price the page can't sell (free, or no amount) is never the one
  // pressed: it reads as changed.
  const card: SaleCard = cardFor(
    item,
    variantId,
    price,
    priceTerms(price) ?? {
      priceMode: 'fixed',
      amount: price.amount ?? 0,
      minimum: null,
      suggested: null,
      maximum: null,
    }
  );
  if (!confirmed) return { gate: { code: 'section-unconfirmed' } };
  const terms = priceTerms(price);
  if (terms && modes.includes(terms.priceMode) && cardCurrent(confirmed, card))
    return {
      sale: {
        product: item.title,
        // "From" the lowest, for a shipped product's sizes (#349) and a
        // service's packages (#348), as the picker and the page say it.
        price: shipped
          ? cardWords(card, CREATOR_SELLING_WORDS.price)
          : item.service
            ? productPriceWords(
                { ...terms, currency: price.currency, service: item.service },
                CREATOR_SELLING_WORDS.price
              )
            : priceWords(price),
        // Pay what you want: the least a buyer pays.
        amount: card.amount,
        currency: card.currency.toLowerCase(),
        confirmationId: confirmed.id,
      },
    };
  if (sameProduct && shipped) return { gate: { code: 'choices-changed' } };
  // Only a call's length changed (#369): the line says the new length.
  if (
    terms &&
    modes.includes(terms.priceMode) &&
    card.minutes &&
    onlyLengthChanged(confirmed, card)
  )
    return {
      gate: { code: 'length-changed', newLength: lengthWords(card.minutes) },
    };
  if (terms && onlyServiceChanged(confirmed, card))
    return { gate: { code: 'service-changed' } };
  return sameProduct
    ? { gate: { code: 'price-changed', newPrice: priceWords(price) } }
    : { gate: { code: 'section-unconfirmed' } };
}

/** Whether a section's product, as Buildbase has it now, is shipped. */
function shipsOf(section: SellingSection, context: SellingContext): boolean {
  const ref = cleanSellRef(section.sell);
  if (!ref || sellKind(ref) !== 'item') return false;
  const { itemId } = ref as ItemSell;
  return (
    Object.hasOwn(context.items, itemId) &&
    isShipped(context.items[itemId]?.typeKey)
  );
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
    // Something shipped needs a Shipping and returns policy too (#349).
    const ships = selling.some((section) => shipsOf(section, context));
    if (!terms || !refund || !privacy || (ships && !context.policies.shipping))
      gates.push({
        code: 'policies-missing',
        blockId: null,
        section: null,
        ...(ships ? { ships: true as const } : {}),
      });
    if (!context.contact) page('seller-contact-missing');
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

/** Where each fix button goes, under a page's address in the app. */
export function sellingPaths(workspaceId: string) {
  const at = `/sites/${workspaceId}`;
  return {
    /** The publish screen's buy box (#19). */
    buy: `${at}/publish#buy`,
    /** Selling > Start selling (#187, #1065): set up, agree to the Seller terms. */
    startSelling: sellingTabPath(workspaceId, 'setup'),
    /** Selling > Overview (#1065): the seller's figures. */
    sellingSettings: sellingTabPath(workspaceId, 'overview'),
    /** Selling > Products (#1065): products and their files. */
    sellingProducts: sellingTabPath(workspaceId, 'products'),
    /** Selling > Orders (#1065): orders and refunds. */
    sellingOrders: sellingTabPath(workspaceId, 'orders'),
    /** Selling > Payouts (#1065): Stripe, the balance and payouts. */
    sellingPayments: sellingTabPath(workspaceId, 'payouts'),
    /** Selling > Seller details (#1065): how buyers reach the seller. */
    sellerDetails: sellingTabPath(workspaceId, 'details'),
    /** Selling > Shipping (#349): where the page ships, and its rates. */
    sellingShipping: sellingTabPath(workspaceId, 'shipping'),
    policies: `${at}/settings?open=policies#policies`,
    /** Settings > Section packs (#196). */
    packs: `${at}/settings?open=packs#packs`,
    /** The section in the editor: its sale card (#189) is in its settings. */
    section: (blockId: string) => `${at}/edit?block=${blockId}`,
    /** See what buyers see (#189): the section's buyer journey. */
    buyers: (blockId: string) => `${at}/buyers/${blockId}`,
  };
}

/** A pack's name as the Needs a fix line writes it: "Growth". */
export const packWord = (pack: PaidPack) =>
  PACK_NAMES[pack].replace(/ pack$/, '');

/**
 * Needs a fix, grouped (#1037): the page-wide lines first (section null),
 * then one group per section, in the order the gates came. Within a group
 * the lines keep their order.
 */
export interface GateGroup {
  /** The section's name, or null for the page-wide lines. */
  section: string | null;
  /** The section's id, or null for the page-wide lines. */
  blockId: string | null;
  gates: SellingGate[];
}

export function groupGates(gates: SellingGate[]): GateGroup[] {
  const page: GateGroup = { section: null, blockId: null, gates: [] };
  const sections = new Map<string, GateGroup>();
  for (const gate of gates) {
    if (gate.section === null || !gate.blockId) {
      page.gates.push(gate);
      continue;
    }
    const group = sections.get(gate.blockId) ?? {
      section: gate.section,
      blockId: gate.blockId,
      gates: [],
    };
    group.gates.push(gate);
    sections.set(gate.blockId, group);
  }
  return [...(page.gates.length ? [page] : []), ...sections.values()];
}

/** A gate as the creator reads it: the line, its one fix button, where it goes. */
export interface GateLine {
  code: SellingGateCode;
  line: string;
  fix: string;
  href: string;
  /** The fix opens a section of the page (the editor does it in place). */
  blockId: string | null;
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
    const price = gate.pack ? context.prices?.packs?.[gate.pack] : undefined;
    return {
      code: gate.code,
      line: words.line(section, pack),
      fix: price ? words.fix(pack, price) : words.fixNoPrice(pack),
      href: paths.packs,
      blockId: null,
    };
  }
  const words = CREATOR_SELLING_WORDS.publish.needsAFix[gate.code];
  const line = words.line(
    section,
    gate.newPrice ?? gate.newLength ?? (gate.ships ? 'ships' : '')
  );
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
    case 'shipping-missing':
      return to(paths.sellingShipping, words.fix?.() ?? '');
    case 'seller-contact-missing':
      // Set in Selling > Seller details (#1065).
      return to(paths.sellerDetails, words.fix?.() ?? '');
    case 'product-empty':
    case 'free-countries':
    case 'call-place':
    case 'service-setup':
      // The product is made in Selling > Products (#1065).
      return to(paths.sellingProducts, words.fix?.() ?? '');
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
