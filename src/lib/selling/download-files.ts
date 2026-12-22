/*
 * Files for a download product (#779): where a creator uploads the files a
 * buyer downloads, and publishes them.
 *
 * Buildbase gives a buyer files through a `file` benefit on the item. The
 * benefit names a release series (`seriesId`); the seller uploads files
 * into a release of that series and publishes it, and every buyer's order
 * then offers the published files (`readOrderView` in order.ts). Buildbase's
 * product form (SellerItems) has no way to add a `file` benefit, so the app
 * adds one itself, with a series named after the item, and shows
 * Buildbase's files screen (SellerFiles) for that series.
 *
 * A free download (#365) is its own item type, `free-download`, and gives
 * files the same way: everything here treats the two alike (FILE_TYPES).
 *
 * Plain data and functions with no imports, so node's test runner and the
 * client screen share them.
 */

/** The item type a download is in Buildbase (SECTION_ITEM_TYPES). */
export const DOWNLOAD_TYPE = 'download';

/**
 * The item type a free download is in Buildbase (#365, the owner's call of
 * Dec 21): priced free only, with no buyer-country list, so a claim is
 * never refused for one. The `download` type keeps its country list (left
 * out VAT areas, #821), and Buildbase refuses a free claim under one.
 */
export const FREE_DOWNLOAD_TYPE = 'free-download';

/**
 * The item types that give buyers files: a download and a free download.
 * Files, releases, the product lists and the order page treat both alike.
 */
export const FILE_TYPES: ReadonlySet<string> = new Set([
  DOWNLOAD_TYPE,
  FREE_DOWNLOAD_TYPE,
]);

/** Whether items of this type give buyers files. */
export const givesFiles = (typeKey: unknown): boolean =>
  typeof typeKey === 'string' && FILE_TYPES.has(typeKey);

/** A price's mode, as price-terms.ts names them. */
type Mode = 'fixed' | 'pwyw' | 'free';

/**
 * The price modes each file type takes. An item's type can't change in
 * Buildbase, so a download stays paid (a fixed price or pay what you
 * want) and a free download stays free.
 */
export const FILE_TYPE_MODES: Readonly<Record<string, readonly Mode[]>> = {
  [DOWNLOAD_TYPE]: ['fixed', 'pwyw'],
  [FREE_DOWNLOAD_TYPE]: ['free'],
};

/** The type a new product with a price of this mode is made as. */
export const fileTypeFor = (mode: Mode): string =>
  mode === 'free' ? FREE_DOWNLOAD_TYPE : DOWNLOAD_TYPE;

/**
 * Whether an item of `typeKey` can take a price of `mode`: false only for
 * a file type that doesn't take it (a download made free, or a free
 * download given a price). Other types are left to Buildbase.
 */
export function typeTakesMode(typeKey: string, mode: Mode): boolean {
  const modes = Object.hasOwn(FILE_TYPE_MODES, typeKey)
    ? FILE_TYPE_MODES[typeKey]
    : null;
  return modes === null || modes.includes(mode);
}

/** The id the app gives the file benefit it adds. */
export const FILES_BENEFIT_ID = 'files';

/** Buildbase takes a benefit's seriesId up to 64 characters. */
const SERIES_MAX = 64;
const ITEM_ID = /^[A-Za-z0-9_-]{1,48}$/;

/**
 * The release series the app names for an item's files: one series per
 * product, so two products never share files. Null for an id that can't
 * make one.
 */
export function seriesFor(itemId: string): string | null {
  if (!ITEM_ID.test(itemId)) return null;
  const series = `levuche-${itemId}`;
  return series.length <= SERIES_MAX ? series : null;
}

type Fields = Record<string, unknown>;
const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * An item type as Buildbase's product form (ItemEditor) takes it (a
 * published type, its rules in `definition`), with the price modes a file
 * type takes (FILE_TYPE_MODES) and no others: a
 * download's form never offers free, so a free product is always made as
 * a free download. A mode the item already has stays, so the form still
 * shows its price, and the sheet says why it can't stay (crossedPrice). Other types, or a type with none of its modes left,
 * come back as they are.
 */
export function formTypeOf<
  T extends {
    key: string;
    definition: { pricing: { modes: readonly string[] } };
  },
>(type: T, has: readonly string[] = []): T {
  if (!Object.hasOwn(FILE_TYPE_MODES, type.key)) return type;
  const takes: readonly string[] = FILE_TYPE_MODES[type.key];
  const { pricing } = type.definition;
  const modes = pricing.modes.filter(
    (mode) => takes.includes(mode) || has.includes(mode)
  );
  return modes.length && modes.length !== pricing.modes.length
    ? ({
        ...type,
        definition: { ...type.definition, pricing: { ...pricing, modes } },
      } as T)
    : type;
}

/**
 * How an item's price crosses its type (typeTakesMode), or null when it
 * doesn't: `free-download` for a download with a free price (made before
 * free downloads had their own type), `paid` for a free download with a
 * price. The product sheet says why it can't stay so.
 */
export type CrossedPrice = 'free-download' | 'paid';
export function crossedPrice(item: unknown): CrossedPrice | null {
  if (!isRecord(item) || typeof item.typeKey !== 'string') return null;
  const typeKey = item.typeKey;
  for (const variant of Array.isArray(item.variants) ? item.variants : []) {
    const prices =
      isRecord(variant) && Array.isArray(variant.prices) ? variant.prices : [];
    for (const price of prices)
      if (
        isRecord(price) &&
        price.retired !== true &&
        (price.mode === 'fixed' ||
          price.mode === 'pwyw' ||
          price.mode === 'free') &&
        !typeTakesMode(typeKey, price.mode)
      )
        return price.mode === 'free' ? 'free-download' : 'paid';
  }
  return null;
}

/** The modes of an item's prices that aren't retired, each once. */
export function priceModesOf(item: unknown): string[] {
  const modes = new Set<string>();
  if (isRecord(item) && Array.isArray(item.variants))
    for (const variant of item.variants)
      if (isRecord(variant) && Array.isArray(variant.prices))
        for (const price of variant.prices)
          if (
            isRecord(price) &&
            price.retired !== true &&
            typeof price.mode === 'string'
          )
            modes.add(price.mode);
  return [...modes];
}

/**
 * Items of the file types, read one list a type, as one list newest
 * first by createdAt (items without one last, in the order given).
 */
export function newestFirst<T>(lists: readonly (readonly T[])[]): T[] {
  const at = (item: T) =>
    isRecord(item) && typeof item.createdAt === 'string' ? item.createdAt : '';
  // Newest first; one without a date after the dated ones.
  return lists
    .flat()
    .map((item, index) => ({ item, index, at: at(item) }))
    .sort((a, b) => (a.at === b.at ? a.index - b.index : a.at < b.at ? 1 : -1))
    .map(({ item }) => item);
}

/** A benefit list as Buildbase gives it, only its objects. */
const benefitsOf = (item: unknown): Fields[] =>
  isRecord(item) && Array.isArray(item.benefits)
    ? item.benefits.filter(isRecord)
    : [];

/**
 * The series of the item's first `file` benefit that names one, or null
 * when it gives no files yet.
 */
export function filesSeriesOf(item: unknown): string | null {
  for (const one of benefitsOf(item))
    if (
      one.kind === 'file' &&
      typeof one.seriesId === 'string' &&
      one.seriesId !== ''
    )
      return one.seriesId;
  return null;
}

/** An id for the new benefit that no benefit of the item has yet. */
function freeId(taken: ReadonlySet<string>) {
  if (!taken.has(FILES_BENEFIT_ID)) return FILES_BENEFIT_ID;
  for (let at = 2; ; at += 1)
    if (!taken.has(`${FILES_BENEFIT_ID}-${at}`))
      return `${FILES_BENEFIT_ID}-${at}`;
}

/**
 * The item's content with a `file` benefit added for `series`: every buyer
 * gets every release published later (`latest`), titled with the
 * product's name. A variant that names its own benefits (`benefitIds`)
 * gets the new one too, so every price of the product gives the files.
 * An item that already gives files comes back unchanged.
 */
export function withFiles<T extends object>(
  draft: T,
  series: string,
  title: string
): T {
  const fields = draft as Fields;
  if (filesSeriesOf(fields) !== null) return draft;
  const benefits = benefitsOf(fields);
  const id = freeId(
    new Set(benefits.map((one) => String(one.id ?? '')).filter(Boolean))
  );
  const benefit = {
    id,
    kind: 'file',
    title: title.trim().slice(0, 120) || 'Files',
    seriesId: series,
    updatePolicy: 'latest',
  };
  const variants = Array.isArray(fields.variants)
    ? fields.variants.map((variant) =>
        isRecord(variant) &&
        Array.isArray(variant.benefitIds) &&
        variant.benefitIds.length > 0 &&
        !variant.benefitIds.includes(id)
          ? { ...variant, benefitIds: [...variant.benefitIds, id] }
          : variant
      )
    : fields.variants;
  return {
    ...draft,
    benefits: [
      ...(Array.isArray(fields.benefits) ? fields.benefits : []),
      benefit,
    ],
    ...(variants === undefined ? {} : { variants }),
  } as T;
}

/** A download as the files screen lists it. */
export interface DownloadProduct {
  id: string;
  title: string;
  /** Buildbase's status: draft, published, unlisted and so on. */
  status: string;
}

/**
 * The workspace's downloads that can take files, from Buildbase's list of
 * its own items: every download or free download that isn't archived,
 * newest first as Buildbase lists them.
 */
export function downloadProducts(items: readonly unknown[]): DownloadProduct[] {
  return items.flatMap((item) => {
    if (!isRecord(item) || !givesFiles(item.typeKey)) return [];
    const id = typeof item._id === 'string' ? item._id : '';
    const status = typeof item.status === 'string' ? item.status : '';
    if (!seriesFor(id) || status === 'archived') return [];
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    return [{ id, title, status }];
  });
}

/*
 * After an upload, Buildbase can answer "the file is being checked" before
 * it has finished storing the file. Buildbase's files screen shows that as
 * an error and doesn't look again, so the new file stays hidden until the
 * screen is opened again. While that error shows, the app looks at the
 * seller's files itself, sooner at first, then less often, and opens the
 * screen again once Buildbase has more files than the screen lists.
 */

/** Quick looks first, for a file that lands within a minute. */
const QUICK_LOOKS = 12;
const QUICK_MS = 5_000;
/** Then slower ones, up to about ten minutes in all. */
const SLOW_LOOKS = 36;
const SLOW_MS = 15_000;

/**
 * How long to wait before the next look at the seller's files, after
 * `looks` looks, or null once the app should stop and leave it to the
 * creator's own "Refresh files".
 */
export function nextFilesLook(looks: number): number | null {
  if (!Number.isInteger(looks) || looks < 0) return null;
  if (looks < QUICK_LOOKS) return QUICK_MS;
  if (looks < QUICK_LOOKS + SLOW_LOOKS) return SLOW_MS;
  return null;
}

/** Whether Buildbase holds files that the files screen doesn't list yet. */
export function hasUnlistedFiles(stored: number, listed: number): boolean {
  return Number.isFinite(stored) && Number.isFinite(listed) && stored > listed;
}
