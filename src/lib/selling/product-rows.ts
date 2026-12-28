/*
 * The Products tab's table (#1035): one row per product, from Buildbase's
 * list of the seller's own items, with the sections of the page that show
 * it and how many it sold.
 *
 * Plain TypeScript with only type imports from the app, so node's test
 * runner loads it.
 */
import type { DraftLike } from './gates.ts';
import { CALL_TYPE } from './calls.ts';
import { sellingSections } from './gates.ts';
import {
  livePriceWords,
  type PriceInWords,
  priceWords,
  readLivePrice,
} from './price-terms.ts';
import { choicesOf, choicesText, isShipped } from './shipped.ts';
import { itemSellOf } from './products.ts';
import { MEMBERSHIP_TYPE, readMembership } from './memberships.ts';
import { productPriceWords } from './service-words.ts';
import { SERVICE_TYPE } from './services.ts';
import {
  matchesSearch,
  pageOf,
  readSort,
  sortRows,
  type TablePage,
  type TableQuery,
  type TableSort,
} from '../table.ts';

/**
 * The kind of product an item type is, for the words of its sheet (#1280):
 * a free download, a tip, something shipped (#349), a call (#369), custom
 * work (#348), a membership (#346) or (any other) a download. Each kind has its own sections on
 * the page.
 */
export type ProductKind =
  'download' | 'free' | 'tip' | 'shipped' | 'call' | 'service' | 'membership';

export function productKind(typeKey: string | undefined): ProductKind {
  if (typeKey === 'free-download') return 'free';
  if (typeKey === 'tip') return 'tip';
  if (isShipped(typeKey)) return 'shipped';
  if (typeKey === CALL_TYPE) return 'call';
  if (typeKey === SERVICE_TYPE) return 'service';
  if (typeKey === MEMBERSHIP_TYPE) return 'membership';
  return 'download';
}

/**
 * A type's name in the table: Buildbase's own, or ours while those are still
 * on their way, which can be many seconds after the products. Never the bare
 * key ("free-download"), unless it's a type nobody here knows.
 */
export const typeName = (
  key: string,
  itemTypes: readonly { key: string; name: string }[],
  ours: Readonly<Record<string, string>>
): string => itemTypes.find((one) => one.key === key)?.name ?? ours[key] ?? key;

/**
 * Where a product no section shows goes next, in its sheet (#1280). A
 * draft's line says to publish it first: a section's list offers only
 * products that are on sale, so "add a section and pick it there" alone
 * sends its creator to an empty list.
 */
export const notOnPageWords = (
  kind: ProductKind,
  status: string | undefined,
  words: {
    notOnPage: Readonly<Record<ProductKind, string>>;
    notOnPageDraft: Readonly<Record<ProductKind, string>>;
  }
): string =>
  status === 'draft' ? words.notOnPageDraft[kind] : words.notOnPage[kind];

/** How many products a page of the table holds. */
export const PRODUCTS_PER_PAGE = 25;
/** Products the table reads at once, to search, filter and sort them all. */
export const PRODUCTS_READ_MAX = 100;

/** A section of the page that shows a product: its name and block id. */
export interface PageSection {
  label: string;
  blockId: string;
}

/** One row of the Products table. */
export interface ProductRow {
  id: string;
  title: string;
  typeKey: string;
  /** Buildbase's status: draft, published, unlisted and so on. */
  status: string;
  /** The first variant's first price in words, or '' when it has none. */
  price: string;
  /** That price in minor units (pay what you want: its least), for sorting. */
  amount: number | null;
  /** The page's sections that show it, in page order. */
  onPage: PageSection[];
  /** Units kept by buyers over the sales range, or null when not known. */
  sold: number | null;
  /**
   * Given away (#365): its price reads "Free", and `sold` counts the
   * people who claimed it, never "subscribers".
   */
  free?: true;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const firstPrice = (item: Record<string, unknown>): unknown => {
  const variants = Array.isArray(item.variants) ? item.variants : [];
  for (const variant of variants) {
    if (!isRecord(variant) || !Array.isArray(variant.prices)) continue;
    const price = variant.prices.find(isRecord);
    if (price) return price;
  }
  return null;
};

/** An item's variants with every price it still sells at, for choicesOf. */
const allPrices = (item: Record<string, unknown>) => ({
  variants: (Array.isArray(item.variants) ? item.variants : [])
    .filter(isRecord)
    .map((variant) => ({
      id: String(variant.id ?? ''),
      prices: (Array.isArray(variant.prices) ? variant.prices : [])
        .filter(isRecord)
        .filter((one) => one.retired !== true)
        .map(readLivePrice),
    })),
});

/**
 * The section names of the draft that pick each item, by item id: what
 * "On your page" says. A section with no product picked names none.
 */
export function sectionsByItem(
  draft: DraftLike | null
): Record<string, PageSection[]> {
  const shown: Record<string, PageSection[]> = {};
  if (!draft) return shown;
  for (const section of sellingSections(draft)) {
    const sell = itemSellOf(section.sell);
    if (!sell) continue;
    (shown[sell.itemId] ??= []).push({
      label: section.label,
      blockId: section.blockId,
    });
  }
  return shown;
}

/** How many variants Buildbase's sales figures name, the best sellers first. */
export const SOLD_ROWS_MAX = 10;

/** Units sold by item id, and whether that names every item that sold. */
export interface Sold {
  units: Readonly<Record<string, number>>;
  /** False when Buildbase's list was full: an item it leaves out may have sold. */
  all: boolean;
}

/**
 * Units sold by item id, from Buildbase's top items: one row per variant,
 * so an item's variants add up. Every row it answers counts: the SDK's
 * bestSellersOf keeps five, so the sixth product read 0.
 */
export function soldByItem(
  rows: readonly { itemId: string; units: number }[]
): Sold {
  const units: Record<string, number> = {};
  for (const row of rows)
    units[row.itemId] = (units[row.itemId] ?? 0) + Math.max(0, row.units);
  return { units, all: rows.length < SOLD_ROWS_MAX };
}

/**
 * Whether the products are still on their way: until the first answer, no
 * "No products yet" (#1280). Buildbase's hook isn't `loading` yet while its
 * session loads, and has no products and no error either, so a list that
 * never started loading is a wait too, not an empty one.
 */
export const productsWaiting = (read: {
  loading: boolean;
  /** Whether it has been loading at least once. */
  started: boolean;
  error: unknown;
  count: number;
}): boolean =>
  read.count === 0 && !read.error && (read.loading || !read.started);

/**
 * The table's rows, in Buildbase's order. `sold` is null when the sales
 * figures didn't load: then every row says it doesn't know, never 0. So does
 * a row that a full list of best sellers leaves out.
 */
export function productRows(
  items: readonly unknown[],
  {
    onPage,
    sold,
    words,
  }: {
    onPage: Readonly<Record<string, readonly PageSection[]>>;
    sold: Sold | null;
    words: PriceInWords;
  }
): ProductRow[] {
  return items.flatMap((item) => {
    if (!isRecord(item) || typeof item._id !== 'string' || !item._id) return [];
    const id = item._id;
    const price = firstPrice(item);
    const live = price ? readLivePrice(price) : null;
    // A shipped product's sizes may differ in price (#349): "From $12.00".
    // So may a service's packages (#348), as the editor and the page say.
    const choices =
      live && (isShipped(item.typeKey) || item.typeKey === SERVICE_TYPE)
        ? choicesText(choicesOf(allPrices(item), live.currency))
        : '';
    // A membership says its lowest month (#346), or its first price when a
    // page can't sell it yet.
    const membership = readMembership(item);
    return [
      {
        id,
        title: typeof item.title === 'string' ? item.title.trim() : '',
        typeKey: typeof item.typeKey === 'string' ? item.typeKey : '',
        status: typeof item.status === 'string' ? item.status : '',
        price:
          live && live.currency && (live.amount !== null || live.mode)
            ? live.mode === 'free'
              ? words.free
              : membership
                ? productPriceWords(
                    {
                      amount: membership.tiers[0].month.amount,
                      currency: live.currency,
                      membership,
                    },
                    words
                  )
                : choices
                  ? priceWords(
                      {
                        amount: live.amount ?? 0,
                        currency: live.currency,
                        choices,
                      },
                      words
                    )
                  : livePriceWords(live, words)
            : '',
        amount: live
          ? live.mode === 'free'
            ? 0
            : (live.amount ?? live.minimum ?? null)
          : null,
        onPage: [...(onPage[id] ?? [])],
        sold: sold ? (sold.units[id] ?? (sold.all ? 0 : null)) : null,
        ...(live?.mode === 'free' && live.currency
          ? { free: true as const }
          : {}),
      },
    ];
  });
}

export const PRODUCT_COLUMNS = [
  'product',
  'type',
  'price',
  'status',
  'onPage',
  'sold',
] as const;
export type ProductColumn = (typeof PRODUCT_COLUMNS)[number];

/** In Buildbase's order (newest changed first), until a header says otherwise. */
export const PRODUCT_SORT: TableSort<ProductColumn | ''> = {
  key: '',
  desc: false,
};

/** The filters, in the order they show; each only when it has products. */
export const PRODUCT_STATES = [
  'published',
  'unlisted',
  'draft',
  'pending_review',
  'rejected',
  'archived',
] as const;
export type ProductState = (typeof PRODUCT_STATES)[number];

export interface ProductWords {
  type: (typeKey: string) => string;
  status: (status: string) => string;
}

/** Everything a product can be found by. */
export const productTexts = (row: ProductRow, words: ProductWords) => [
  row.id,
  row.title,
  words.type(row.typeKey),
  row.price,
  words.status(row.status),
  ...row.onPage.map((one) => one.label),
];

const productValue = (
  row: ProductRow,
  key: ProductColumn | '',
  words: ProductWords
) => {
  switch (key) {
    case 'product':
      return row.title;
    case 'type':
      return words.type(row.typeKey);
    case 'price':
      return row.amount;
    case 'status':
      return words.status(row.status);
    case 'onPage':
      return row.onPage.length ? row.onPage[0].label : null;
    case 'sold':
      return row.sold;
    default:
      return null;
  }
};

export interface ProductsShown {
  page: TablePage<ProductRow>;
  sort: TableSort<ProductColumn | ''>;
  /** How many of the searched products have each status, '' being all. */
  counts: Record<'' | ProductState, number>;
  state: '' | ProductState;
}

/** The products a query shows: searched, counted, filtered, sorted, paged. */
export function productsShown(
  rows: readonly ProductRow[],
  query: TableQuery,
  words: ProductWords,
  per = PRODUCTS_PER_PAGE
): ProductsShown {
  const found = rows.filter((row) =>
    matchesSearch(query.q, productTexts(row, words))
  );
  const counts = { '': found.length } as ProductsShown['counts'];
  for (const state of PRODUCT_STATES)
    counts[state] = found.filter((row) => row.status === state).length;
  const state = (PRODUCT_STATES as readonly string[]).includes(query.state)
    ? (query.state as ProductState)
    : '';
  const sort = readSort<ProductColumn | ''>(
    query,
    PRODUCT_COLUMNS,
    PRODUCT_SORT
  );
  const kept = state ? found.filter((row) => row.status === state) : found;
  const sorted = sort.key
    ? sortRows(kept, sort, (row, key) => productValue(row, key, words))
    : kept;
  return { page: pageOf(sorted, query.page, per), sort, counts, state };
}

/** Days the Sold column covers: a year, inside Buildbase's 366-day most. */
export const SOLD_DAYS = 364;

/** The first day (YYYY-MM-DD) of the Sold column's range, ending `now`. */
export function soldSince(now: Date): string {
  return new Date(now.getTime() - SOLD_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
}
