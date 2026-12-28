/*
 * The product picker (#188): which of the page's own products a selling
 * section can sell, and the `sell` ref a pick writes.
 *
 * A page sells only its own workspace's items (D3, rule 3), and a section
 * only the item types it takes: Featured product and Product in a list
 * sell downloads at a fixed price or pay what you want (#188, #357), the
 * Tip jar sells tips, pay what you want only (#361), a Booking section
 * sells calls, at a fixed price or free (#369), a Service section sells
 * custom work at a fixed price (#348), a Membership section sells a
 * membership paid by the month or year (#346), and a Free download gives
 * away a free download, its own item type, priced free (#365). The price
 * shown is the item's, never typed (rule 2).
 *
 * Plain data and functions with only type imports (node's test runner
 * can't load ui's own code), so the editor's actions and the tests share
 * them; the Buildbase reads are in src/lib/selling.ts.
 */
import type { ItemSell } from '@levuche/ui';
import type { ProductBlockType } from '../blocks.ts';
import { CALL_TYPE, type CallTimes } from './calls.ts';
import type { LiveItem } from './gates.ts';
import {
  itemMinutes,
  type PriceMode,
  type PriceTerms,
  priceTerms,
} from './price-terms.ts';
import {
  MEMBERSHIP_TABLE,
  MEMBERSHIP_TYPE,
  type MembershipTerms,
} from './memberships.ts';
import { SERVICE_TYPE, type ServiceTerms } from './services.ts';
import { choicesOf, choicesText, isShipped, readChoices } from './shipped.ts';

/** An id ui's cleanItemSell takes (system/sell.ts in @levuche/ui). */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The item a saved `sell` names, as ui reads an ItemSell, or null. */
export function itemSellOf(value: unknown): ItemSell | null {
  if (typeof value !== 'object' || value === null) return null;
  const sell = value as Record<string, unknown>;
  const { itemId, variantId, priceId } = sell;
  return typeof itemId === 'string' &&
    typeof variantId === 'string' &&
    typeof priceId === 'string' &&
    [itemId, variantId, priceId].every((id) => ID.test(id))
    ? { itemId, variantId, priceId }
    : null;
}

/**
 * The key the editor draws a picked product's price under (#188): never a
 * saved setting (the panel has no such field, so savedProps drops it).
 */
export const PRODUCT_PRICE_SHOWN = 'productPriceShown';

/**
 * The picked product's currency code ("USD"), drawn in beside its price
 * for a Tip jar (#361), whose amounts are minor units of that currency.
 * Never saved, like PRODUCT_PRICE_SHOWN.
 */
export const PRODUCT_CURRENCY_SHOWN = 'productCurrencyShown';

/**
 * The picked call's length ("30 min"), drawn in beside its price for a
 * Booking section (#369). Never saved, like PRODUCT_PRICE_SHOWN.
 */
export const PRODUCT_LENGTH_SHOWN = 'productLengthShown';

/**
 * The picked service's packages, deposit and delivery time, drawn in for a
 * Service section (#348). Never saved, like PRODUCT_PRICE_SHOWN.
 */
export const PRODUCT_SERVICE_SHOWN = 'productServiceShown';

/**
 * The picked membership's tiers, prices and trial, drawn in for a
 * Membership section (#346). Never saved, like PRODUCT_PRICE_SHOWN.
 */
export const PRODUCT_MEMBERSHIP_SHOWN = 'productMembershipShown';

/**
 * The item types each selling section takes, by its type. A Free download
 * (`lead-magnet`, #365) gives away a `free-download`: its own Buildbase
 * type, priced free only and with no buyer-country list (the owner's call
 * of Dec 21, since the `download` type keeps one and Buildbase refuses a
 * free claim under it). `download` stays on the list so a download with a
 * free price still works if its type ever takes one; the free-countries
 * gate (pickRefusal) still guards it.
 */
export const SECTION_ITEM_TYPES: Readonly<
  Record<ProductBlockType, readonly string[]>
> = {
  // Something shipped (#349) sells in the same two sections (P13).
  'featured-pack': ['download', 'physical'],
  'pack-row': ['download', 'physical'],
  'lead-magnet': ['free-download', 'download'],
  // A Tip jar sells a tip (#361), which is pay what you want only.
  'tip-jar': ['tip'],
  // A Booking section sells a call, booked by time (#369).
  'booking-card': [CALL_TYPE],
  // A Service section sells custom work (#348).
  'service-card': [SERVICE_TYPE],
  // A Membership section sells a membership (#346).
  [MEMBERSHIP_TABLE]: [MEMBERSHIP_TYPE],
};

/**
 * The item types sold only at a price the buyer chooses (#342 settled 4):
 * a fixed price on one of these can't be picked or sold.
 */
export const BUYER_CHOOSES_TYPES: ReadonlySet<string> = new Set(['tip']);

/**
 * The prices each selling section sells: a paid section a fixed price or
 * pay what you want, a Free download only a free price (#365). A free
 * price in a paid section, or a paid one in a Free download, is never
 * listed, picked or put on sale.
 */
export const SECTION_PRICE_MODES: Readonly<
  Record<ProductBlockType, readonly PriceMode[]>
> = {
  'featured-pack': ['fixed', 'pwyw'],
  'pack-row': ['fixed', 'pwyw'],
  'lead-magnet': ['free'],
  'tip-jar': ['pwyw'],
  // A call may be free (#344, B-S7): the buyer still picks a time.
  'booking-card': ['fixed', 'free'],
  'service-card': ['fixed'],
  [MEMBERSHIP_TABLE]: ['fixed'],
};

/** What a selling section takes: its item types and its price modes. */
export const sectionTakes = (type: ProductBlockType) => ({
  types: SECTION_ITEM_TYPES[type],
  modes: SECTION_PRICE_MODES[type],
});

/**
 * Why a product can't be picked for a section though it is of a type the
 * section takes, or null when it can be (#365, decision 7): a free item
 * with buyer countries, because Buildbase refuses such a claim. A section
 * that sells paid products too (a Booking section, #369) refuses only the
 * free ones among them.
 */
export type PickRefusal = 'free-countries';
export function pickRefusal(
  item: LiveItem | null,
  modes: readonly PriceMode[]
): PickRefusal | null {
  if (!item || !modes.includes('free') || !item.buyerCountries?.length)
    return null;
  const onlyFree = modes.every((mode) => mode === 'free');
  return onlyFree ||
    item.variants.some((one) => one.prices.some((p) => p.mode === 'free'))
    ? 'free-countries'
    : null;
}

/** A product as the picker lists it: what's shown and what a pick writes. */
export interface PageProduct {
  id: string;
  title: string;
  /** Its short line, for a section with no words of its own (#1038). */
  summary?: string;
  typeKey: string;
  variantId: string;
  priceId: string;
  /** In minor units, such as cents. */
  amount: number;
  /** As Buildbase gives it, such as "usd". */
  currency: string;
  /** Pay what you want (#357): amount is its minimum. */
  priceMode?: PriceMode;
  minimum?: number | null;
  suggested?: number | null;
  maximum?: number | null;
  /** A shipped product (#349): every size's price (shipped.ts). */
  choices?: string;
  /** A call's times and one booking's slots (#369); none otherwise. */
  call?: CallTimes;
  bookingSlots?: number;
  /** Custom work (#348): its packages, deposit, delivery and questions. */
  service?: ServiceTerms;
  /** A membership (#346): its tiers, prices and trial. */
  membership?: MembershipTerms;
}

/**
 * The product a section can sell from `item`, or null: an item of this
 * workspace's own, of a type the section takes, with a price a page can
 * sell (priceTerms: a fixed price, pay what you want, #357, or free, #365)
 * of a mode the section takes: its first variant's first one, as
 * Buildbase lists them. A free item with buyer countries is never one
 * (pickRefusal).
 */
export function pageProduct(
  item: LiveItem | null,
  workspaceId: string,
  types: readonly string[],
  modes: readonly PriceMode[] = ['fixed', 'pwyw']
): PageProduct | null {
  if (!item) return null;
  if (item.seller.type !== 'workspace' || item.seller.id !== workspaceId)
    return null;
  if (!types.includes(item.typeKey)) return null;
  // A call Buildbase has no times for can't be booked (#369).
  if (item.typeKey === CALL_TYPE && !item.call) return null;
  // Custom work a page can't sell yet, such as one with no delivery time.
  if (item.typeKey === SERVICE_TYPE && !item.service) return null;
  if (item.typeKey === MEMBERSHIP_TYPE && !item.membership) return null;
  if (pickRefusal(item, modes)) return null;
  const buyerChooses = BUYER_CHOOSES_TYPES.has(item.typeKey);
  const takes = (one: LiveItem['variants'][number]['prices'][number]) => {
    const terms = priceTerms(one);
    return (
      terms !== null &&
      modes.includes(terms.priceMode) &&
      (!buyerChooses || terms.priceMode === 'pwyw') &&
      // Something shipped sells at a fixed price only (#349).
      (!isShipped(item.typeKey) || terms.priceMode === 'fixed')
    );
  };
  // A membership's section names its first tier's month (#346), whatever
  // order the item keeps its variants in.
  const first = item.membership?.tiers[0].month.variantId;
  for (const variant of item.variants) {
    if (first && variant.id !== first) continue;
    const price = variant.prices.find(takes);
    const terms = price && priceTerms(price);
    if (!variant.id || !price || !terms) continue;
    const product: PageProduct = {
      id: item.id,
      title: item.title,
      ...(item.summary ? { summary: item.summary } : {}),
      typeKey: item.typeKey,
      variantId: variant.id,
      priceId: price.id,
      currency: price.currency,
      ...terms,
      ...(isShipped(item.typeKey)
        ? { choices: choicesText(choicesOf(item, price.currency)) }
        : {}),
      ...(item.call ? { call: item.call } : {}),
      ...(variant.bookingSlots ? { bookingSlots: variant.bookingSlots } : {}),
      ...(item.service ? { service: item.service } : {}),
      ...(item.membership ? { membership: item.membership } : {}),
    };
    // Ids ui wouldn't take never reach a page.
    if (itemSellOf(productSell(product))) return product;
  }
  return null;
}

/** The products a section can sell, from the workspace's items. */
export function pageProducts(
  items: readonly (LiveItem | null)[],
  workspaceId: string,
  types: readonly string[],
  modes: readonly PriceMode[] = ['fixed', 'pwyw']
): PageProduct[] {
  return items
    .map((item) => pageProduct(item, workspaceId, types, modes))
    .filter((one): one is PageProduct => one !== null);
}

/**
 * A picked product the picker can't list (#1039): a draft, as an agent's
 * pick leaves it, or one no longer on sale. Its name and whether it's a
 * draft, from the item as its seller reads it, so the picker names it
 * instead of the bare word "Product". Null when there is no name to show.
 */
export interface UnlistedProduct {
  title: string;
  draft: boolean;
}
export function unlistedProduct(
  item: Readonly<Record<string, unknown>> | null
): UnlistedProduct | null {
  if (!item || typeof item.title !== 'string') return null;
  const title = item.title.trim().slice(0, 120);
  return title ? { title, draft: item.status === 'draft' } : null;
}

/** The `sell` ref a pick writes: the item, its variant and its price. */
export const productSell = (product: PageProduct): ItemSell => ({
  itemId: product.id,
  variantId: product.variantId,
  priceId: product.priceId,
});

/**
 * An item's summary as Buildbase answers it, for spreading into a LiveItem:
 * nothing when it has none.
 */
export const summaryOf = (
  item: Readonly<Record<string, unknown>>
): { summary?: string } => {
  const summary = typeof item.summary === 'string' ? item.summary.trim() : '';
  return summary ? { summary } : {};
};

/**
 * The words a section takes from the product picked for it: its title and
 * its summary as the line under it (#1038), each only where the section has
 * none, so words the creator wrote are never replaced. They are the
 * section's own from then on: the creator changes them there.
 */
export function wordsFromProduct(
  props: Readonly<Record<string, unknown>>,
  product: Pick<PageProduct, 'title' | 'summary'>
): { title?: string; detail?: string } {
  const empty = (value: unknown) => !String(value ?? '').trim();
  return {
    ...(empty(props.title) && product.title ? { title: product.title } : {}),
    ...(empty(props.detail) && product.summary
      ? { detail: product.summary }
      : {}),
  };
}

/** The item id a section's `sell` names, or null. */
export function pickedItem(props: Record<string, unknown>): string | null {
  const sell = itemSellOf(props.sell);
  return sell ? sell.itemId : null;
}

/**
 * The picked product's price as the section draws it in the editor: the
 * price its `sell` names, from the item as Buildbase has it now, or null
 * when it isn't known or is gone.
 */
export function pickedPrice(
  props: Record<string, unknown>,
  item: LiveItem | null | undefined
): (PriceTerms & { currency: string; choices?: string }) | null {
  const sell = itemSellOf(props.sell);
  if (!sell || !item || item.id !== sell.itemId) return null;
  const price = item.variants
    .find((one) => one.id === sell.variantId)
    ?.prices.find((one) => one.id === sell.priceId);
  const terms = price && priceTerms(price);
  return terms
    ? {
        ...terms,
        currency: price.currency,
        ...(isShipped(item.typeKey)
          ? { choices: choicesText(choicesOf(item, price.currency)) }
          : {}),
      }
    : null;
}

/**
 * The picked call's length in minutes as the section draws it in the
 * editor (#369), or null when it isn't a call or isn't known.
 */
export function pickedMinutes(
  props: Record<string, unknown>,
  item: LiveItem | null | undefined
): number | null {
  const sell = itemSellOf(props.sell);
  return sell && item && item.id === sell.itemId
    ? itemMinutes(item, sell.variantId)
    : null;
}

/** A picked product as the item it came from, for pickedPrice. */
export const productItem = (
  product: PageProduct,
  workspaceId: string
): LiveItem => ({
  id: product.id,
  title: product.title,
  typeKey: product.typeKey,
  seller: { type: 'workspace', id: workspaceId },
  ...(product.call ? { call: product.call } : {}),
  ...(product.service ? { service: product.service } : {}),
  ...(product.membership ? { membership: product.membership } : {}),
  variants: [
    {
      id: product.variantId,
      ...(product.bookingSlots ? { bookingSlots: product.bookingSlots } : {}),
      prices: [
        product.priceMode === 'free'
          ? {
              id: product.priceId,
              currency: product.currency,
              amount: null,
              mode: 'free',
            }
          : product.priceMode === 'pwyw'
            ? {
                id: product.priceId,
                currency: product.currency,
                amount: null,
                mode: 'pwyw',
                minimum: product.minimum ?? product.amount,
                suggested: product.suggested ?? null,
                maximum: product.maximum ?? null,
              }
            : {
                id: product.priceId,
                currency: product.currency,
                amount: product.amount,
              },
      ],
    },
    // A shipped product's other sizes (#349), so its price still reads
    // "From" the lowest.
    ...(readChoices(product.choices) ?? [])
      .filter((one) => one.variantId !== product.variantId)
      .map((one) => ({
        id: one.variantId,
        prices: [
          { id: one.priceId, currency: product.currency, amount: one.amount },
        ],
      })),
  ],
});
