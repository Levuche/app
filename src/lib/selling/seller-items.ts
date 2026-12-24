/*
 * A download product as its seller drafts it (#787): Buildbase's seller
 * routes for items, file uploads and releases, called as the creator's own
 * session, and the plain helpers that turn what an agent sends into an
 * item's content.
 *
 * Everything here stays a draft. An item is created as a draft and only a
 * draft is changed; a release is created as a draft. Publishing an item or
 * a release is the creator's, at Put on sale (#788): nothing here calls
 * Buildbase's publish routes.
 *
 * Plain TypeScript with only type imports from the app, so node's test
 * runner loads it.
 */
import { FREE_DOWNLOAD_TYPE, fileTypeFor } from './download-files.ts';
import type { LiveItem } from './gates.ts';
import { priceTerms, readLivePrice } from './price-terms.ts';
import { summaryOf } from './products.ts';

/** How long one Buildbase answer may take. */
const TIMEOUT_MS = 5000;
/** How long sending a file's bytes to storage may take. */
const UPLOAD_MS = 60_000;

/** Buildbase's limits on an item's words (workspaces.items.create). */
export const PRODUCT_LIMITS = {
  title: 100,
  slug: 100,
  summary: 200,
  description: 20000,
} as const;

/** The ids a new product's one variant and price get. */
export const VARIANT_ID = 'standard';
export const PRICE_ID = 'price';

/** The largest amount Buildbase takes, in minor units. */
const MAX_AMOUNT = 10_000_000_000;

/**
 * The keys a seller's view of an item has that its content doesn't: they
 * come off before the content is sent back with a change (Buildbase's own
 * item form drops the same ones).
 */
export const VIEW_ONLY_KEYS = [
  '_id',
  'typeKey',
  'typeVersion',
  'seller',
  'status',
  'review',
  'soldPriceIds',
  'problems',
  'publishedAt',
  'archivedAt',
  'createdAt',
  'updatedAt',
  'includes',
] as const;

/** A Buildbase answer the tools can't use, with its status and code. */
export class SellerApiError extends Error {
  readonly what: string;
  readonly status: number | string;
  readonly code: string | null;
  constructor(
    what: string,
    status: number | string,
    code: string | null = null
  ) {
    super(
      `Buildbase did not answer ${what} (${status}${code ? ` ${code}` : ''})`
    );
    this.name = 'SellerApiError';
    this.what = what;
    this.status = status;
    this.code = code;
  }
}

type Fields = Record<string, unknown>;
const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A product's price as an agent sends it, in minor units (cents). */
export type ProductPrice =
  | { mode: 'fixed'; currency: string; amount: number }
  | {
      mode: 'pwyw';
      currency: string;
      minimum: number;
      suggested?: number | null;
      maximum?: number | null;
    }
  /** Given away in a Free download section (#365): nothing to pay. */
  | { mode: 'free'; currency: string };

/** The words and price an agent sets on a product. */
export interface ProductFields {
  title?: string;
  slug?: string;
  summary?: string;
  description?: string;
  price?: ProductPrice;
}

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value > 0 &&
  value <= MAX_AMOUNT;

/**
 * The price an agent sent, checked so a page can show it (priceTerms: a
 * fixed price above 0, or a buyer-chosen price with a minimum above 0 and
 * a suggested amount between its minimum and maximum), or why not.
 */
export function readProductPrice(
  value: unknown
): { price: ProductPrice } | { problem: string } {
  if (!isRecord(value)) return { problem: 'price is an object.' };
  const { mode, currency } = value;
  if (typeof currency !== 'string' || !/^[a-z]{3}$/.test(currency))
    return { problem: 'price.currency is three lowercase letters, as usd.' };
  const extra = Object.keys(value).filter(
    (key) =>
      !(
        mode === 'fixed'
          ? ['mode', 'currency', 'amount']
          : mode === 'free'
            ? ['mode', 'currency']
            : ['mode', 'currency', 'minimum', 'suggested', 'maximum']
      ).includes(key)
  );
  if (extra.length)
    return { problem: `price doesn’t take ${extra.join(', ')}.` };
  let price: ProductPrice;
  if (mode === 'fixed') {
    if (!isAmount(value.amount))
      return {
        problem: 'price.amount is a whole number of cents above 0, as 1200.',
      };
    price = { mode, currency, amount: value.amount };
  } else if (mode === 'pwyw') {
    if (!isAmount(value.minimum))
      return {
        problem: 'price.minimum is a whole number of cents above 0, as 500.',
      };
    for (const key of ['suggested', 'maximum'] as const)
      if (
        value[key] !== undefined &&
        value[key] !== null &&
        !isAmount(value[key])
      )
        return {
          problem: `price.${key} is a whole number of cents above 0, or left out.`,
        };
    price = {
      mode,
      currency,
      minimum: value.minimum,
      suggested: (value.suggested as number | undefined) ?? null,
      maximum: (value.maximum as number | undefined) ?? null,
    };
  } else if (mode === 'free') {
    price = { mode, currency };
  } else return { problem: 'price.mode is fixed, pwyw or free.' };
  if (!priceTerms(readLivePrice(buildbasePrice(price, PRICE_ID))))
    return {
      problem:
        'That price can’t be shown on a page: the suggested amount has to be between the minimum and the maximum, and the maximum at least the minimum.',
    };
  return { price };
}

/** A price as Buildbase takes it, with its id. */
function buildbasePrice(price: ProductPrice, id: string): Fields {
  return price.mode === 'fixed'
    ? { id, currency: price.currency, mode: 'fixed', amount: price.amount }
    : price.mode === 'free'
      ? { id, currency: price.currency, mode: 'free' }
      : {
          id,
          currency: price.currency,
          mode: 'pwyw',
          minimum: price.minimum,
          ...(price.suggested != null ? { suggested: price.suggested } : {}),
          ...(price.maximum != null ? { maximum: price.maximum } : {}),
        };
}

/**
 * A slug from a title: lowercase letters, digits and dashes, at most
 * PRODUCT_LIMITS.slug long. "product" when the title has none of those.
 */
export function slugOf(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, PRODUCT_LIMITS.slug)
    .replace(/-+$/, '');
  return slug || 'product';
}

/** A slug as Buildbase takes it here: lowercase letters, digits, dashes. */
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * How many times one buyer (a signed-in person, or a guest's email) may
 * claim a free download (#1279). Buildbase holds a variant to its
 * `stock.perBuyerLimit`; with none, one email could claim again and again.
 */
export const FREE_PER_BUYER_LIMIT = 1;

/**
 * A variant's stock for an item of this type: a free download is held to
 * one claim per buyer, anything else has no limit.
 */
export function stockFor(typeKey: string): Fields {
  return typeKey === FREE_DOWNLOAD_TYPE
    ? { mode: 'none', perBuyerLimit: FREE_PER_BUYER_LIMIT }
    : { mode: 'none' };
}

/**
 * The item's variants with the one-per-buyer limit on every variant of a
 * free download that has none (#1279), or null when nothing changes. A
 * limit the seller set stays as it is.
 */
export function withFreeLimit(item: Fields): Fields[] | null {
  if (item.typeKey !== FREE_DOWNLOAD_TYPE) return null;
  const variants = Array.isArray(item.variants)
    ? item.variants.filter(isRecord)
    : [];
  let changed = false;
  const next = variants.map((variant) => {
    const stock = isRecord(variant.stock) ? variant.stock : { mode: 'none' };
    if (typeof stock.perBuyerLimit === 'number' && stock.perBuyerLimit > 0)
      return variant;
    changed = true;
    return {
      ...variant,
      stock: { ...stock, perBuyerLimit: FREE_PER_BUYER_LIMIT },
    };
  });
  return changed ? next : null;
}

/**
 * A new download's content for workspaces.items.create: its words, one
 * variant with no stock limit and one price. A free price makes it a
 * `free-download`, any other a `download` (fileTypeFor): an item's type
 * can't change later. A free download's variant takes one claim per buyer
 * (stockFor). No benefit yet: its files come with prepare_release
 * (download-files.ts withFiles).
 */
export function newProductBody(
  fields: ProductFields & { title: string; price: ProductPrice }
): Fields {
  const typeKey = fileTypeFor(fields.price.mode);
  return {
    typeKey,
    title: fields.title,
    slug: fields.slug ?? slugOf(fields.title),
    ...(fields.summary !== undefined ? { summary: fields.summary } : {}),
    ...(fields.description !== undefined
      ? { description: fields.description }
      : {}),
    variants: [
      {
        id: VARIANT_ID,
        prices: [buildbasePrice(fields.price, PRICE_ID)],
        stock: stockFor(typeKey),
      },
    ],
  };
}

/** An item's content as the seller sees it, without its view-only keys. */
export function editableContent(item: Fields): Fields {
  const content: Fields = { ...item };
  for (const key of VIEW_ONLY_KEYS) delete content[key];
  return content;
}

/**
 * A draft item's content with the agent's changes, for
 * workspaces.items.update: the words it sent, and its price on the first
 * price of the first variant (kept under that price's id, so a section
 * that names it still does). A free download's variants also get the
 * one-per-buyer limit when they have none (withFreeLimit, #1279), so one
 * made before the limit gets it on its next change. Everything else stays
 * as the seller left it.
 */
export function changedProductBody(
  item: Fields,
  fields: ProductFields
): Fields {
  const content = editableContent(item);
  for (const key of ['title', 'slug', 'summary', 'description'] as const)
    if (fields[key] !== undefined) content[key] = fields[key];
  if (fields.price) {
    const variants = Array.isArray(content.variants)
      ? content.variants.filter(isRecord)
      : [];
    if (!variants.length)
      content.variants = [
        {
          id: VARIANT_ID,
          prices: [buildbasePrice(fields.price, PRICE_ID)],
          stock: stockFor(typeof item.typeKey === 'string' ? item.typeKey : ''),
        },
      ];
    else {
      const [first, ...rest] = variants;
      const prices = Array.isArray(first.prices)
        ? first.prices.filter(isRecord)
        : [];
      const id =
        typeof prices[0]?.id === 'string' && prices[0].id
          ? prices[0].id
          : PRICE_ID;
      content.variants = [
        {
          ...first,
          prices: [buildbasePrice(fields.price, id), ...prices.slice(1)],
        },
        ...rest,
      ];
    }
  }
  const limited = withFreeLimit({ ...content, typeKey: item.typeKey });
  if (limited) content.variants = limited;
  return content;
}

/**
 * An item as its seller reads it, trimmed the way the selling checks read
 * a live one (selling.ts readItem), whatever its status: the product
 * picker's checks (pageProduct) then apply to a draft too.
 */
export function sellerLiveItem(item: Fields): LiveItem | null {
  if (typeof item._id !== 'string') return null;
  const seller = isRecord(item.seller) ? item.seller : {};
  const subject = isRecord(seller.subject) ? seller.subject : seller;
  const variants = Array.isArray(item.variants) ? item.variants : [];
  return {
    id: item._id,
    title: typeof item.title === 'string' ? item.title : '',
    ...summaryOf(item),
    typeKey: typeof item.typeKey === 'string' ? item.typeKey : '',
    seller: { type: String(subject.type ?? ''), id: String(subject.id ?? '') },
    // A free item can't have them (#365): pick_product refuses it.
    buyerCountries: Array.isArray(item.buyerCountries)
      ? item.buyerCountries.filter(
          (code): code is string => typeof code === 'string'
        )
      : [],
    variants: variants.filter(isRecord).map((variant) => ({
      id: String(variant.id ?? ''),
      prices: (Array.isArray(variant.prices) ? variant.prices : [])
        .filter(isRecord)
        .filter((price) => price.retired !== true)
        .map(readLivePrice),
    })),
  };
}

/** A price as tools answer with it: its mode, amounts in cents, currency. */
export function priceAnswer(item: Fields) {
  const live = sellerLiveItem(item);
  const price = live?.variants[0]?.prices[0];
  if (!price) return null;
  return price.mode === 'pwyw'
    ? {
        mode: 'pwyw' as const,
        currency: price.currency,
        minimum: price.minimum ?? null,
        suggested: price.suggested ?? null,
        maximum: price.maximum ?? null,
      }
    : {
        mode: (price.mode ?? 'fixed') as string,
        currency: price.currency,
        amount: price.amount ?? null,
      };
}

/** An upload Buildbase is ready to take the bytes of. */
export interface UploadTarget {
  uploadId: string;
  url: string;
  method: string;
  headers: Record<string, string>;
  maxBytes: number | null;
}

/** The seller routes the product tools use, as the creator's session. */
export interface SellerItemsApi {
  /** The workspace's own items (workspaces.items.list), newest first. */
  list(
    workspaceId: string,
    query: { status?: string; typeKey?: string; limit?: number }
  ): Promise<Fields[]>;
  /** One of the workspace's items as its seller sees it, or null. */
  get(workspaceId: string, itemId: string): Promise<Fields | null>;
  /** A new draft item (workspaces.items.create). */
  create(workspaceId: string, body: Fields): Promise<Fields>;
  /** A draft item's content replaced (workspaces.items.update). */
  update(workspaceId: string, itemId: string, body: Fields): Promise<Fields>;
  /** Starts an upload (workspaces.files.uploads.create). */
  startUpload(
    workspaceId: string,
    file: { name: string; size: number; contentType: string }
  ): Promise<UploadTarget>;
  /** Sends the bytes where startUpload said. */
  sendUpload(target: UploadTarget, bytes: Uint8Array): Promise<void>;
  /** Finishes an upload (workspaces.files.uploads.complete): the file. */
  completeUpload(workspaceId: string, uploadId: string): Promise<Fields>;
  /** A series' releases, newest first (workspaces.releases.list). */
  releases(workspaceId: string, seriesId: string): Promise<Fields[]>;
  /** A new draft release (workspaces.releases.create). */
  createRelease(
    workspaceId: string,
    body: {
      seriesId: string;
      version: string;
      notes: string | null;
      fileIds: string[];
    }
  ): Promise<Fields>;
}

/** The error code in a Buildbase answer's body, if it has one. */
async function codeOf(answer: Response): Promise<string | null> {
  const body = (await answer.json().catch(() => null)) as unknown;
  return isRecord(body) && typeof body.code === 'string' ? body.code : null;
}

/**
 * Buildbase's seller routes for items, uploads and releases, as the
 * creator's session (the dashboard's cookie or an agent's token session).
 */
export function buildbaseSellerItems({
  serverUrl,
  sessionId,
  fetchFn = fetch,
}: {
  serverUrl: string;
  sessionId: string | null | undefined;
  fetchFn?: typeof fetch;
}): SellerItemsApi {
  const base = serverUrl.replace(/\/+$/, '');
  const at = (workspaceId: string) =>
    `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}`;
  const call = async (
    what: string,
    method: string,
    path: string,
    body?: unknown
  ) => {
    if (!sessionId) throw new SellerApiError(what, 'no session');
    const answer = await fetchFn(`${base}${path}`, {
      method,
      headers: {
        'x-session-id': sessionId,
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return answer;
  };
  const json = async (what: string, answer: Response): Promise<Fields> => {
    if (!answer.ok)
      throw new SellerApiError(what, answer.status, await codeOf(answer));
    const body: unknown = await answer.json().catch(() => null);
    if (!isRecord(body)) throw new SellerApiError(what, 'shape');
    return body;
  };
  const docs = (what: string, body: Fields) => {
    if (!Array.isArray(body.docs)) throw new SellerApiError(what, 'shape');
    return body.docs.filter(isRecord);
  };
  return {
    async list(workspaceId, query) {
      const params = new URLSearchParams();
      if (query.status) params.set('status', query.status);
      if (query.typeKey) params.set('typeKey', query.typeKey);
      params.set('limit', String(query.limit ?? 50));
      const what = 'the items';
      return docs(
        what,
        await json(
          what,
          await call(what, 'GET', `${at(workspaceId)}/items?${params}`)
        )
      );
    },
    async get(workspaceId, itemId) {
      const what = 'an item';
      const answer = await call(
        what,
        'GET',
        `${at(workspaceId)}/items/${encodeURIComponent(itemId)}`
      );
      if (answer.status === 404) return null;
      return json(what, answer);
    },
    async create(workspaceId, body) {
      const what = 'a new item';
      return json(
        what,
        await call(what, 'POST', `${at(workspaceId)}/items`, body)
      );
    },
    async update(workspaceId, itemId, body) {
      const what = 'an item change';
      return json(
        what,
        await call(
          what,
          'PUT',
          `${at(workspaceId)}/items/${encodeURIComponent(itemId)}`,
          body
        )
      );
    },
    async startUpload(workspaceId, file) {
      const what = 'a new upload';
      const body = await json(
        what,
        await call(what, 'POST', `${at(workspaceId)}/files/uploads`, file)
      );
      if (typeof body.uploadId !== 'string' || typeof body.url !== 'string')
        throw new SellerApiError(what, 'shape');
      const headers = isRecord(body.headers)
        ? Object.fromEntries(
            Object.entries(body.headers).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string'
            )
          )
        : {};
      return {
        uploadId: body.uploadId,
        url: body.url,
        method: typeof body.method === 'string' ? body.method : 'PUT',
        headers,
        maxBytes: typeof body.maxBytes === 'number' ? body.maxBytes : null,
      };
    },
    async sendUpload(target, bytes) {
      // Only to an https address Buildbase gave: never anywhere else.
      if (!/^https:\/\//i.test(target.url))
        throw new SellerApiError('the upload', 'address');
      const answer = await fetchFn(target.url, {
        method: target.method,
        headers: target.headers,
        body: bytes as unknown as BodyInit,
        signal: AbortSignal.timeout(UPLOAD_MS),
      });
      await answer.body?.cancel().catch(() => {});
      if (!answer.ok) throw new SellerApiError('the upload', answer.status);
    },
    async completeUpload(workspaceId, uploadId) {
      const what = 'a finished upload';
      return json(
        what,
        await call(
          what,
          'POST',
          `${at(workspaceId)}/files/uploads/${encodeURIComponent(uploadId)}/complete`,
          {}
        )
      );
    },
    async releases(workspaceId, seriesId) {
      const what = 'the releases';
      return docs(
        what,
        await json(
          what,
          await call(
            what,
            'GET',
            `${at(workspaceId)}/releases?seriesId=${encodeURIComponent(seriesId)}&limit=10`
          )
        )
      );
    },
    async createRelease(workspaceId, body) {
      const what = 'a new release';
      return json(
        what,
        await call(what, 'POST', `${at(workspaceId)}/releases`, body)
      );
    },
  };
}

/**
 * Whether an item of the workspace's own is still a draft, read as its
 * seller: the sale card's `isDraft` (sale-card-load.ts), so a draft an
 * agent picked reads as a draft and not as gone.
 */
export const draftCheck =
  (api: Pick<SellerItemsApi, 'get'>, workspaceId: string) =>
  async (itemId: string): Promise<boolean> =>
    (await api.get(workspaceId, itemId))?.status === 'draft';
