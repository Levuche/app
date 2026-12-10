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
 * Plain data and functions with no imports, so node's test runner and the
 * client screen share them.
 */

/** The item type a download is in Buildbase (SECTION_ITEM_TYPES). */
export const DOWNLOAD_TYPE = 'download';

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
 * its own items: every download that isn't archived, newest first as
 * Buildbase lists them.
 */
export function downloadProducts(items: readonly unknown[]): DownloadProduct[] {
  return items.flatMap((item) => {
    if (!isRecord(item) || item.typeKey !== DOWNLOAD_TYPE) return [];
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
