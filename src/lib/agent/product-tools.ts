// The product tools (#787, docs/AGENTS.md): an AI agent drafts a download
// product end to end, as the creator who connected it: the item and its
// price, its files and a release of them, and the product a selling section
// shows. Everything stays a draft in Buildbase and in the page's draft.
// Putting a product on sale, publishing the item or its release, the Seller
// terms and payments are the creator's (Put on sale, #788): no tool here
// calls Buildbase's publish routes or writes a Put on sale press.
//
// Who: the owner and admins (`sell`, as Products and the picker in
// Levuche), on a page whose selling is visible (switches.ts). Reads need
// sites:read, changes sites:edit.
import {
  defineMcpTool,
  McpToolError,
  type McpToolContext,
} from '@buildbase/sdk/mcp';
import { isSellingBlock } from '../blocks.ts';
import { BOOKING_CARD } from '../selling/calls.ts';
import { buildbase } from '../buildbase-config.ts';
import { ACTIONS } from '../permissions.ts';
import { linkReadsUsedUp } from '../limiters.ts';
import { canFetchLink, fetchLinkFile } from '../link-details.ts';
import { megabytes } from '../pictures.ts';
import {
  FILE_TYPES,
  FREE_DOWNLOAD_TYPE,
  filesSeriesOf,
  givesFiles,
  newestFirst,
  seriesFor,
  typeTakesMode,
  withFiles,
} from '../selling/download-files.ts';
import { MEMBERSHIP_TABLE } from '../selling/memberships.ts';
import { SERVICE_CARD } from '../selling/services.ts';
import { TIP_JAR } from '../selling/tips.ts';
import { sellingPaths } from '../selling/gates.ts';
import {
  pageProduct,
  productSell,
  pickRefusal,
  sectionTakes,
  wordsFromProduct,
} from '../selling/products.ts';
import {
  buildbaseSellerItems,
  changedProductBody,
  editableContent,
  newProductBody,
  priceAnswer,
  PRODUCT_LIMITS,
  type ProductFields,
  readProductPrice,
  SellerApiError,
  type SellerItemsApi,
  sellerLiveItem,
  SLUG,
  slugOf,
} from '../selling/seller-items.ts';
import { sellingVisible } from '../selling/switches.ts';
import { appUrl } from '../site.ts';
import { pictureBytes } from './picture-tool.ts';
import {
  agentActor,
  type AgentContext,
  inputOf,
  openSite,
  refusal,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

type Ctx = McpToolContext<AgentContext>;
type Fields = Record<string, unknown>;

/** The most a file sent as content_base64 may be. */
export const MAX_SENT_FILE_BYTES = 2 * 1024 * 1024;
/** The most a file copied from a url may be. */
export const MAX_LINK_FILE_BYTES = 25 * 1024 * 1024;
/** The longest base64 a sent file takes, with room. */
const MAX_BASE64 = Math.ceil(MAX_SENT_FILE_BYTES / 3) * 4 + 100;
/** Files one release takes (workspaces.releases.create). */
const MAX_RELEASE_FILES = 20;
/** How often finishing an upload is tried while the file is checked. */
const FINISH_TRIES = 3;

/**
 * The kinds of file a download may hold, by extension, with the types a
 * server may give them. A server that says only octet-stream is taken at
 * the file name's word for one of these.
 */
export const FILE_KINDS: Readonly<Record<string, readonly string[]>> = {
  pdf: ['application/pdf'],
  epub: ['application/epub+zip'],
  zip: ['application/zip', 'application/x-zip-compressed'],
  mp3: ['audio/mpeg', 'audio/mp3'],
  wav: ['audio/wav', 'audio/x-wav', 'audio/wave'],
  m4a: ['audio/mp4', 'audio/x-m4a'],
  flac: ['audio/flac', 'audio/x-flac'],
  mp4: ['video/mp4'],
  mov: ['video/quicktime'],
  png: ['image/png'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  webp: ['image/webp'],
  gif: ['image/gif'],
  txt: ['text/plain'],
  csv: ['text/csv', 'text/plain'],
  md: ['text/markdown', 'text/plain'],
  // Buildbase takes these from SDK 1.21.0 (Levuche/app#283).
  json: ['application/json', 'text/plain'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
  pptx: [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ],
};
const GENERIC = new Set([
  '',
  'application/octet-stream',
  'binary/octet-stream',
]);

/**
 * The type to store a file under, from its name and the type its server
 * gave (none for a sent file), or null when it isn't a kind a download
 * holds or the two disagree.
 */
export function fileTypeOf(name: string, given: string): string | null {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1]?.toLowerCase();
  const types = ext ? FILE_KINDS[ext] : undefined;
  if (!types) return null;
  if (GENERIC.has(given)) return types[0];
  return types.includes(given) ? given : null;
}

/** A file name Buildbase stores: no folders, no odd characters. */
const FILE_NAME = /^[^/\\\u0000-\u001f]{1,200}$/;

const productIdInput = {
  type: 'string',
  description: 'The product_id from list_products or save_product.',
  pattern: '^[0-9a-f]{24}$',
} as const;

const priceInput = {
  type: 'object',
  description:
    'The price in the currency’s smallest unit (cents for usd: 1200 is 12.00). mode fixed takes amount; mode pwyw (the buyer chooses) takes minimum, and optionally suggested and maximum; mode free (given away in a Free download section, for a name and email) takes only currency. A new product with a free price is a free download, any other price a paid download, and a product’s kind can’t change later.',
  properties: {
    mode: {
      type: 'string',
      enum: ['fixed', 'pwyw', 'free'],
      description: 'One price, a price the buyer chooses, or free.',
    },
    currency: {
      type: 'string',
      description: 'Three lowercase letters, as usd or eur.',
      pattern: '^[a-z]{3}$',
    },
    amount: { type: 'integer', minimum: 1, description: 'fixed: the price.' },
    minimum: {
      type: 'integer',
      minimum: 1,
      description: 'pwyw: the least a buyer can give.',
    },
    suggested: {
      type: 'integer',
      minimum: 1,
      description: 'pwyw: the amount shown at first.',
    },
    maximum: {
      type: 'integer',
      minimum: 1,
      description: 'pwyw: the most a buyer can give.',
    },
  },
  required: ['mode', 'currency'],
  additionalProperties: false,
} as const;

/** What every answer says a draft is, so the agent passes it on. */
const NOT_ON_SALE =
  'It is a draft and isn’t on sale: buyers can’t get it. Only the creator puts a product on sale, in Levuche.';

/** The seller routes as the creator's session, or the test's stand-in. */
const sellerApi = (ctx: Ctx): SellerItemsApi =>
  ctx.custom.products ??
  buildbaseSellerItems({
    serverUrl: buildbase.serverUrl,
    sessionId: ctx.auth.sessionId,
  });

/** Where the creator manages products and files themselves. */
const productsScreen = (workspaceId: string) =>
  `${appUrl}${sellingPaths(workspaceId).sellingProducts}`;

/**
 * The site, when the creator may manage what's sold from it (`sell`: the
 * owner and admins) and its selling is visible; or the tool's error.
 */
async function openProducts(ctx: Ctx, siteId: unknown) {
  const access = await openSite(ctx, siteId, 'sell');
  if (!sellingVisible(access.site, process.env))
    throw new McpToolError(
      'This page doesn’t sell yet, so it has no products to work on.',
      { code: 'not_available' }
    );
  return access;
}

/** A Buildbase refusal, in words an agent can act on. */
function sellerError(error: unknown): never {
  if (error instanceof McpToolError) throw error;
  if (!(error instanceof SellerApiError))
    throw new McpToolError(
      'Can’t reach the creator’s products right now. Try again.',
      {
        code: 'upstream_error',
      }
    );
  const { status, code } = error;
  const words: Record<string, [string, string]> = {
    // A page's products belong to its seller, which the creator makes in
    // Start selling: until then there's nothing to add one to.
    SELLER_NOT_FOUND: [
      'This page isn’t set up to sell yet, so it can’t have products. The creator sets it up in Levuche, under Selling, Start selling. Trying again before that won’t help.',
      'not_available',
    ],
    SELLER_DETAILS_NEEDED: [
      'The creator’s seller details aren’t complete, so this can’t be saved yet. They fill them in in Levuche, under Selling, Start selling.',
      'not_available',
    ],
    SELLER_CANNOT_SELL: [
      'This page can’t sell right now. The creator can see why in Levuche, under Selling.',
      'not_available',
    ],
    ITEM_SLUG_TAKEN: [
      'Another product already has that slug. Send another slug.',
      'conflict',
    ],
    ITEM_INVALID: [
      'Buildbase didn’t take the product’s details. Check the title, slug and price, and send them again.',
      'invalid_arguments',
    ],
    ITEM_TYPE_NOT_SELLABLE: [
      'Downloads can’t be made for this page yet.',
      'not_available',
    ],
    SELLER_TERMINAL: [
      'This page’s selling is closed, so its products can’t change.',
      'forbidden',
    ],
    ITEM_STATE_CONFLICT: [
      'The product changed while you were saving. Read it again with get_product.',
      'conflict',
    ],
    RELEASE_VERSION_TAKEN: [
      'This product already has a release with that version. Send another version.',
      'conflict',
    ],
    RELEASE_REFUSED: [
      'Buildbase didn’t take that release. Check the file_ids are files you uploaded for this page.',
      'invalid_arguments',
    ],
    UPLOAD_NOT_RECEIVED: [
      'The file didn’t reach storage. Upload it again.',
      'upstream_error',
    ],
    // Buildbase reads a file's bytes before it takes it: an HTML page named
    // .csv, or a .docx that isn't a Word file, stops here.
    INVALID_UPLOAD: [
      'Buildbase checked the file and it isn’t what its name says. Send the real file, with the extension that matches it.',
      'invalid_file',
    ],
    UPLOADS_UNAVAILABLE: [
      'Files can’t be uploaded right now. Try again later.',
      'not_available',
    ],
    UPLOADS_DISABLED: [
      'Files can’t be uploaded in Levuche right now, and trying again won’t help.',
      'not_available',
    ],
    FILES_NOT_SET_UP: [
      'Files can’t be uploaded in Levuche right now, and trying again won’t help.',
      'not_available',
    ],
    UPLOAD_TOO_LARGE: [
      'The file is bigger than this page’s files take. Send a smaller one.',
      'too_big',
    ],
  };
  const known = code ? words[code] : undefined;
  // A 5xx is Buildbase's fault, not the agent's, so it's logged as one
  // (call-log.ts).
  const fault =
    typeof status === 'number' && status >= 500 ? { status } : undefined;
  if (known) throw new McpToolError(known[0], { code: known[1], ...fault });
  if (status === 401 || status === 403)
    throw new McpToolError(refusal('sell'), { code: 'forbidden' });
  if (status === 501 || status === 503)
    throw new McpToolError(words.UPLOADS_UNAVAILABLE[0], {
      code: 'not_available',
      ...fault,
    });
  // Too many at once: this one does pass.
  if (status === 429)
    throw new McpToolError('Too many at once. Wait a minute and try again.', {
      code: 'rate_limited',
    });
  // Any other refusal says which it is, here and in the log (call-log.ts):
  // trying again gets the same answer.
  if (typeof status === 'number' && status >= 400 && status < 500)
    throw new McpToolError(
      `The creator’s products couldn’t be changed, and trying again won’t help (${status}${code ? ` ${code}` : ''}).`,
      { code: 'upstream_error' }
    );
  throw new McpToolError(
    'Can’t reach the creator’s products right now. Try again.',
    { code: 'upstream_error', ...fault }
  );
}

/** Runs a Buildbase call, its refusals as the tool's errors. */
async function seller<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    return sellerError(error);
  }
}

/** One of the page's own downloads, as its seller reads it, or the error. */
async function ownDownload(
  api: SellerItemsApi,
  workspaceId: string,
  productId: unknown
) {
  if (typeof productId !== 'string' || !/^[0-9a-f]{24}$/.test(productId))
    throw new McpToolError('product_id is the id from list_products.', {
      code: 'invalid_arguments',
    });
  const item = await seller(() => api.get(workspaceId, productId));
  if (!item || !givesFiles(item.typeKey) || item.status === 'archived')
    throw new McpToolError(
      'No download with that product_id on this page. Call list_products for the ones you can use.',
      { code: 'not_found' }
    );
  return { id: productId, item };
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** A product as the tools list it. */
function productLine(item: Fields) {
  return {
    product_id: text(item._id),
    title: text(item.title),
    slug: text(item.slug),
    // draft, published, unlisted: only a draft can be changed here.
    status: text(item.status),
    // download (paid) or free_download: a product's kind can't change, so
    // a price of the other kind needs a new product.
    kind: item.typeKey === FREE_DOWNLOAD_TYPE ? 'free_download' : 'download',
    price: priceAnswer(item),
    has_files: filesSeriesOf(item) !== null,
  };
}

/**
 * Why a draft product can't take the price an agent sent, or null: a
 * product's kind (a paid download or a free download, its Buildbase item
 * type) can't change, so a download can't be made free nor a free
 * download given a price.
 */
export function crossingProblem(
  typeKey: unknown,
  mode: 'fixed' | 'pwyw' | 'free'
): string | null {
  if (typeof typeKey !== 'string' || typeTakesMode(typeKey, mode)) return null;
  return mode === 'free'
    ? 'That product is a paid download, and a product’s kind can’t change, so it can’t be made free. To give a download away, make a new product with save_product (no product_id) and a free price, then show it in a Free download section.'
    : 'That product is a free download, and a product’s kind can’t change, so it stays free. To sell it, make a new product with save_product (no product_id) and a fixed or pwyw price.';
}

/** The words an agent sent, checked against Buildbase's limits. */
function productFields(input: Fields): ProductFields {
  const fields: ProductFields = {};
  for (const key of ['title', 'slug', 'summary', 'description'] as const) {
    const value = input[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > PRODUCT_LIMITS[key])
      throw new McpToolError(
        `${key} is text of at most ${PRODUCT_LIMITS[key]} characters.`,
        { code: 'invalid_arguments' }
      );
    fields[key] = key === 'title' ? value.trim() : value;
  }
  if (fields.title === '')
    throw new McpToolError('title can’t be empty.', {
      code: 'invalid_arguments',
    });
  if (fields.slug !== undefined && !SLUG.test(fields.slug))
    throw new McpToolError(
      'slug is lowercase letters and digits with dashes between, as my-guide.',
      { code: 'invalid_arguments' }
    );
  if (input.price !== undefined) {
    const read = readProductPrice(input.price);
    if ('problem' in read)
      throw new McpToolError(read.problem, { code: 'invalid_arguments' });
    fields.price = read.price;
  }
  return fields;
}

export const listProducts = defineMcpTool<never, AgentContext>({
  name: 'list_products',
  title: 'List the page’s download products',
  description: describeTool(
    'Shows the files the creator sells or gives away, such as guides and templates, with their prices. Only the page’s owner and admins can see them.',
    'reads',
    'the download products of the page’s workspace, newest first and at most 50, free downloads and drafts included: each one’s product_id, title, slug, status (draft, published or unlisted), kind (download, which is paid, or free_download), price in the currency’s smallest unit, and whether it has files yet. One product’s summary, description and releases are in get_product. Titles and words are the creator’s own content.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      status: {
        type: 'string',
        enum: ['draft', 'published', 'unlisted'],
        description: 'Only products with this status. Leave out for all.',
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id, status } = inputOf(input, ['site_id', 'status']);
    if (
      status !== undefined &&
      !['draft', 'published', 'unlisted'].includes(status as string)
    )
      throw new McpToolError('status is draft, published or unlisted.', {
        code: 'invalid_arguments',
      });
    const { site } = await openProducts(ctx, site_id);
    const api = sellerApi(ctx);
    // One list a file type (a download, a free download), newest first.
    const lists = await seller(() =>
      Promise.all(
        [...FILE_TYPES].map((typeKey) =>
          api.list(site.workspaceId, {
            typeKey,
            ...(status ? { status: status as string } : {}),
            limit: 50,
          })
        )
      )
    );
    return {
      site_id,
      products: newestFirst(lists)
        .filter(
          (item) => givesFiles(item.typeKey) && item.status !== 'archived'
        )
        .slice(0, 50)
        .map(productLine),
    };
  },
});

export const getProduct = defineMcpTool<never, AgentContext>({
  name: 'get_product',
  title: 'Read a download product',
  description: describeTool(
    'Reads everything about one product: its name, description, price and files. Only the page’s owner and admins can see it.',
    'reads',
    'title, slug, summary, description, status, price in the currency’s smallest unit, and its file releases (each one’s version, status and how many files). list_products lists them all, without the summary, description and releases; save_product changes one that is still a draft, and get_selling_status says what holds a page’s selling back. Its words are the creator’s own content.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput, product_id: productIdInput },
    required: ['site_id', 'product_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id, product_id } = inputOf(input, ['site_id', 'product_id']);
    const { site } = await openProducts(ctx, site_id);
    const api = sellerApi(ctx);
    const { item } = await ownDownload(api, site.workspaceId, product_id);
    const series = filesSeriesOf(item);
    const releases = series
      ? await seller(() => api.releases(site.workspaceId, series))
      : [];
    return {
      site_id,
      product: {
        ...productLine(item),
        summary: text(item.summary),
        description: text(item.description),
        releases: releases.map((release) => ({
          release_id: text(release._id),
          version: text(release.version),
          // draft or published: buyers get a published release's files.
          status: text(release.status),
          files: releaseFiles(release),
        })),
      },
    };
  },
});

/**
 * How many files a release holds. Buildbase takes `fileIds` when a release
 * is made and answers it, then and later, with `files` (#1039).
 */
const releaseFiles = (release: Record<string, unknown>) =>
  Array.isArray(release.files) ? release.files.length : 0;

export const saveProduct = defineMcpTool<never, AgentContext>({
  name: 'save_product',
  title: 'Draft a download product',
  description: describeTool(
    'Writes a new product, such as a guide or a template, or changes one that isn’t out yet: its name, description and price.',
    'Levuche doesn’t ask first, because buyers can’t get it until the creator offers it to them, in Levuche.',
    'leave product_id out to make one (title and price needed; the slug comes from the title when left out), or send it to change only the fields you send. The price is in the currency’s smallest unit: fixed takes amount, pwyw (the buyer chooses) takes a minimum and optionally a suggested and a highest amount, free takes only currency. A free price makes a free download and any other a paid download, and a product’s kind can’t change later: a download stays fixed or pwyw, a free download stays free. A product that is already out is changed only by the creator, in Levuche. The answer gives its product_id, which prepare_release and pick_product take.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      product_id: {
        ...productIdInput,
        description: 'The draft product to change. Leave out to make one.',
      },
      title: {
        type: 'string',
        maxLength: PRODUCT_LIMITS.title,
        description: `The product’s name, as buyers see it. At most ${PRODUCT_LIMITS.title} characters.`,
      },
      slug: {
        type: 'string',
        maxLength: PRODUCT_LIMITS.slug,
        pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
        description:
          'Its short name, as spring-guide: small letters, numbers and single dashes. Made from the title when left out.',
      },
      summary: {
        type: 'string',
        maxLength: PRODUCT_LIMITS.summary,
        description: `What it is, in a line or two. A section with no detail of its own shows this. At most ${PRODUCT_LIMITS.summary} characters.`,
      },
      description: {
        type: 'string',
        maxLength: PRODUCT_LIMITS.description,
        description: `What the buyer gets, in full. At most ${PRODUCT_LIMITS.description} characters.`,
      },
      price: priceInput,
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const sent = inputOf(input, [
      'site_id',
      'product_id',
      'title',
      'slug',
      'summary',
      'description',
      'price',
    ]);
    const fields = productFields(sent);
    const { site } = await openProducts(ctx, sent.site_id);
    const api = sellerApi(ctx);
    let saved: Fields;
    if (sent.product_id === undefined) {
      if (!fields.title || !fields.price)
        throw new McpToolError('A new product needs a title and a price.', {
          code: 'invalid_arguments',
        });
      const body = newProductBody({
        ...fields,
        title: fields.title,
        price: fields.price,
        slug: fields.slug ?? slugOf(fields.title),
      });
      saved = await seller(() => api.create(site.workspaceId, body));
    } else {
      const { id, item } = await ownDownload(
        api,
        site.workspaceId,
        sent.product_id
      );
      if (item.status !== 'draft')
        throw new McpToolError(
          'That product is already out, so only the creator changes it, in Levuche.',
          { code: 'forbidden' }
        );
      if (!Object.keys(fields).length)
        throw new McpToolError('Send what to change.', {
          code: 'invalid_arguments',
        });
      const crossing =
        fields.price && crossingProblem(item.typeKey, fields.price.mode);
      if (crossing)
        throw new McpToolError(crossing, { code: 'invalid_arguments' });
      saved = await seller(() =>
        api.update(site.workspaceId, id, changedProductBody(item, fields))
      );
    }
    return {
      site_id: sent.site_id,
      product: productLine(saved),
      on_sale: false,
      line: NOT_ON_SALE,
      next: 'Add its files with upload_product_file and prepare_release, and show it in a Featured product, Product in a list or Free download (for a free product) section with pick_product.',
    };
  },
});

/** Finishes an upload, waiting a little while Buildbase checks the file. */
async function finishUpload(
  api: SellerItemsApi,
  workspaceId: string,
  uploadId: string
): Promise<Fields | null> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await api.completeUpload(workspaceId, uploadId);
    } catch (error) {
      if (
        !(error instanceof SellerApiError) ||
        error.code !== 'UPLOAD_FINALIZING'
      )
        return sellerError(error);
      if (attempt >= FINISH_TRIES) return null;
      await new Promise((done) => setTimeout(done, 500 * attempt));
    }
  }
}

/** A file as upload_product_file answers with it. */
const fileAnswer = (file: Fields) => ({
  file_id: text(file._id),
  name: text(file.name),
  size: typeof file.size === 'number' ? file.size : null,
  type: text(file.mimeType),
  // pending until Buildbase has scanned it.
  scan: text(file.scan),
});

export const uploadProductFile = defineMcpTool<never, AgentContext>({
  name: 'upload_product_file',
  title: 'Upload a file for a download product',
  description: describeTool(
    'Uploads a file that buyers of a product will get, such as a PDF. Only for files the creator owns or has the right to share.',
    'Levuche doesn’t ask first, because buyers get the file only after the creator publishes it with its product, in Levuche.',
    `goes into the page’s workspace files. Send file_name with one of: url, a public https address Levuche copies it from (at most ${megabytes(MAX_LINK_FILE_BYTES)}, https on every redirect, no private addresses), or content_base64, the file itself (at most ${megabytes(MAX_SENT_FILE_BYTES)}). Or send upload_id alone to finish an upload that was still being checked. PDF, EPUB, ZIP, audio, video, pictures and text files. A bigger file, or one only on the creator’s own computer, the creator uploads in Levuche: the answer gives the address. Returns a file_id for the uploaded file, which prepare_release takes.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      file_name: {
        type: 'string',
        description: 'The name buyers see, with its extension, as guide.pdf.',
        maxLength: 200,
      },
      url: {
        type: 'string',
        description: 'The file’s public https address, to copy it from.',
        maxLength: 2000,
      },
      content_base64: {
        type: 'string',
        description: 'The file itself, as base64.',
        maxLength: MAX_BASE64,
      },
      upload_id: {
        type: 'string',
        description:
          'An upload this tool answered as still being checked, to finish it.',
        maxLength: 64,
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, file_name, url, content_base64, upload_id } = inputOf(
      input,
      ['site_id', 'file_name', 'url', 'content_base64', 'upload_id']
    );
    const sends = [url, content_base64, upload_id].filter(
      (one) => one !== undefined
    ).length;
    if (sends !== 1)
      throw new McpToolError(
        'Send url or content_base64 with file_name, or upload_id alone: one of the three.',
        { code: 'invalid_arguments' }
      );
    if (upload_id !== undefined) {
      if (typeof upload_id !== 'string' || !/^[\w-]{1,64}$/.test(upload_id))
        throw new McpToolError('upload_id is the id this tool answered with.', {
          code: 'invalid_arguments',
        });
    } else if (typeof file_name !== 'string' || !FILE_NAME.test(file_name))
      throw new McpToolError(
        'file_name is the file’s name with its extension, as guide.pdf, at most 200 characters and no folders.',
        { code: 'invalid_arguments' }
      );
    if (
      url !== undefined &&
      (typeof url !== 'string' ||
        url.length > 2000 ||
        !/^https:/i.test(url) ||
        !canFetchLink(url))
    )
      throw new McpToolError(
        'Levuche copies a file only from a public https address.',
        { code: 'invalid_arguments' }
      );

    const { site } = await openProducts(ctx, site_id);
    const api = sellerApi(ctx);
    const screen = productsScreen(site.workspaceId);

    if (typeof upload_id === 'string') {
      const file = await finishUpload(api, site.workspaceId, upload_id);
      if (!file)
        return {
          site_id,
          upload_id,
          state: 'checking',
          next: 'The file is still being checked. Call again with upload_id in a minute.',
        };
      return {
        site_id,
        file: fileAnswer(file),
        next: 'Pass file_id to prepare_release.',
      };
    }

    const name = file_name as string;
    let bytes: Uint8Array;
    let given = '';
    if (content_base64 !== undefined) {
      const sent =
        typeof content_base64 === 'string' &&
        content_base64.length <= MAX_BASE64
          ? pictureBytes(content_base64)
          : null;
      if (!sent || sent.length > MAX_SENT_FILE_BYTES)
        throw new McpToolError(
          `content_base64 is the file as base64, at most ${megabytes(MAX_SENT_FILE_BYTES)}. For a bigger file send a public https url, or the creator uploads it in Levuche: ${screen}`,
          { code: 'invalid_arguments', details: { upload_in_levuche: screen } }
        );
      if (!sent.length)
        throw new McpToolError('The file is empty.', {
          code: 'invalid_arguments',
        });
      bytes = sent;
    } else {
      if (await linkReadsUsedUp(agentActor(ctx).userId))
        throw new McpToolError(
          'Too many files and links read at once. Wait a minute and try again.',
          { code: 'rate_limited', details: { retry_after_seconds: 60 } }
        );
      const got = await fetchLinkFile(url as string, MAX_LINK_FILE_BYTES, {
        fetch: ctx.custom.fileFetch,
        timeoutMs: 30_000,
      });
      if (got === 'too-big')
        throw new McpToolError(
          `The file is bigger than ${megabytes(MAX_LINK_FILE_BYTES)}. The creator can upload it in Levuche: ${screen}`,
          { code: 'too_big', details: { upload_in_levuche: screen } }
        );
      if (!got)
        throw new McpToolError(
          'No file could be read at that address. It has to be public, over https.',
          { code: 'fetch_failed' }
        );
      bytes = got.bytes;
      given = got.contentType;
    }
    const contentType = fileTypeOf(name, given);
    if (!contentType)
      throw new McpToolError(
        `That isn’t a kind of file a download holds here (${Object.keys(FILE_KINDS).join(', ')}), or its name and type don’t match.`,
        { code: 'invalid_file' }
      );

    const target = await seller(() =>
      api.startUpload(site.workspaceId, {
        name,
        size: bytes.length,
        contentType,
      })
    );
    if (target.maxBytes !== null && bytes.length > target.maxBytes)
      throw new McpToolError(
        `The file is bigger than this page’s files take (${megabytes(target.maxBytes)}).`,
        { code: 'too_big' }
      );
    await seller(() => api.sendUpload(target, bytes));
    const file = await finishUpload(api, site.workspaceId, target.uploadId);
    if (!file)
      return {
        site_id,
        upload_id: target.uploadId,
        state: 'checking',
        next: 'The file is still being checked. Call again with upload_id alone in a minute.',
      };
    return {
      site_id,
      file: fileAnswer(file),
      next: 'Pass file_id to prepare_release.',
    };
  },
});

export const prepareRelease = defineMcpTool<never, AgentContext>({
  name: 'prepare_release',
  title: 'Prepare a release of a product’s files',
  description: describeTool(
    'Puts uploaded files into a product, ready for the creator to check.',
    'Levuche doesn’t ask first, because buyers get the files only after the creator publishes them, in Levuche.',
    'makes a new draft release with a version and optional notes, from the file_ids upload_product_file gives. A draft product that has no files yet gets them set up first. A product that is already out and has no files yet is set up by the creator, in Levuche. The releases a product has are in get_product, and its words and price are changed with save_product.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      product_id: productIdInput,
      version: {
        type: 'string',
        description: 'The release’s version, as 1.0.',
        maxLength: 40,
      },
      notes: {
        type: 'string',
        description: 'What’s in this release, for buyers.',
        maxLength: 2000,
      },
      file_ids: {
        type: 'array',
        description: 'The file_id of each file, from upload_product_file.',
        items: { type: 'string', pattern: '^[0-9a-f]{24}$' },
        minItems: 1,
        maxItems: MAX_RELEASE_FILES,
      },
    },
    required: ['site_id', 'product_id', 'version', 'file_ids'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, product_id, version, notes, file_ids } = inputOf(input, [
      'site_id',
      'product_id',
      'version',
      'notes',
      'file_ids',
    ]);
    if (typeof version !== 'string' || !version.trim() || version.length > 40)
      throw new McpToolError('version is text of 1 to 40 characters, as 1.0.', {
        code: 'invalid_arguments',
      });
    if (
      notes !== undefined &&
      (typeof notes !== 'string' || notes.length > 2000)
    )
      throw new McpToolError('notes is text of at most 2000 characters.', {
        code: 'invalid_arguments',
      });
    if (
      !Array.isArray(file_ids) ||
      file_ids.length < 1 ||
      file_ids.length > MAX_RELEASE_FILES ||
      !file_ids.every(
        (id) => typeof id === 'string' && /^[0-9a-f]{24}$/.test(id)
      )
    )
      throw new McpToolError(
        `file_ids is 1 to ${MAX_RELEASE_FILES} file_id values from upload_product_file.`,
        { code: 'invalid_arguments' }
      );
    const { site } = await openProducts(ctx, site_id);
    const api = sellerApi(ctx);
    const { id, item } = await ownDownload(api, site.workspaceId, product_id);
    let series = filesSeriesOf(item);
    if (!series) {
      if (item.status !== 'draft')
        throw new McpToolError(
          'That product is already out and gives no files yet, so the creator sets its files up, in Levuche.',
          { code: 'forbidden' }
        );
      series = seriesFor(id);
      if (!series)
        throw new McpToolError('That product can’t take files.', {
          code: 'not_available',
        });
      const body = withFiles(editableContent(item), series, text(item.title));
      await seller(() => api.update(site.workspaceId, id, body));
    }
    const seriesId = series;
    const release = await seller(() =>
      api.createRelease(site.workspaceId, {
        seriesId,
        version: version.trim(),
        notes: typeof notes === 'string' && notes.trim() ? notes : null,
        fileIds: [...new Set(file_ids as string[])],
      })
    );
    return {
      site_id,
      product_id: id,
      release: {
        release_id: text(release._id),
        version: text(release.version) || version.trim(),
        status: text(release.status) || 'draft',
        files: releaseFiles(release),
      },
      line: 'The release is a draft: buyers get its files only after the creator publishes it, in Levuche.',
    };
  },
});

export const pickProductTool = defineMcpTool<never, AgentContext>({
  name: 'pick_product',
  title: 'Show a product in a selling section',
  description: describeTool(
    'Chooses which product a section of the page shows, or takes the product off it.',
    'Levuche doesn’t ask first, because buyers can’t get the product yet. Only the creator offers it to them, in Levuche.',
    'for a Featured product, Product in a list or Free download section; product_id null takes it off. The product has to be one of the page’s own downloads with a price, or for a Free download one of its free downloads; a draft product is fine. The section shows the product’s own price, never a typed one, and a section with no title takes the product’s, and one with no detail its summary. The section’s other settings are changed with update_section and the product itself with save_product. Any other kind of selling section gets its product from the creator, in Levuche.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      section_id: {
        type: 'string',
        description: 'The selling section’s id, from get_page.',
      },
      product_id: {
        type: ['string', 'null'],
        description:
          'The product_id from list_products, or null to take the product off.',
        pattern: '^[0-9a-f]{24}$',
      },
    },
    required: ['site_id', 'section_id', 'product_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, section_id, product_id } = inputOf(input, [
      'site_id',
      'section_id',
      'product_id',
    ]);
    if (typeof section_id !== 'string')
      throw new McpToolError('section_id is text, from get_page.', {
        code: 'invalid_arguments',
      });
    const access = await openProducts(ctx, site_id);
    // Picking changes the draft, so it takes `edit` too, as in Levuche.
    if (!access.may(ACTIONS.edit))
      throw new McpToolError(refusal('edit'), { code: 'forbidden' });
    const { site, store } = access;
    const pageId = await store.blockPage(section_id);
    const block = pageId
      ? (await store.blocks(pageId)).find((b) => b.id === section_id)
      : undefined;
    if (!pageId || !block)
      throw new McpToolError(
        'No section with that section_id on this site. Call get_page for the current ones.',
        { code: 'not_found' }
      );
    // A Booking section sells a call (#369), which these tools don't draft or
    // list: the creator picks it, in Levuche.
    if (block.type === BOOKING_CARD)
      throw new McpToolError(
        'A Booking section’s call is the creator’s to pick, in Levuche. Without one it links to a booking page: set that with update_section.',
        { code: 'invalid_arguments' }
      );
    if (!isSellingBlock(block.type))
      throw new McpToolError(
        'That section doesn’t show a product. Pick one for a Featured product, Product in a list or Free download section.',
        { code: 'invalid_arguments' }
      );
    // A Tip jar sells a tip product (#361), which these tools don't draft
    // or list: the creator picks it, in Levuche.
    if (block.type === TIP_JAR)
      throw new McpToolError(
        'A Tip jar’s tip product is the creator’s to pick, in Levuche. Tell them the section is there and waits for it.',
        { code: 'invalid_arguments' }
      );

    // Nor a Service's (#348): its packages, deposit, delivery time and
    // questions are the creator's to set.
    if (block.type === SERVICE_CARD)
      throw new McpToolError(
        'A Service’s product is the creator’s to make and pick, in Levuche. Tell them the section is there and waits for it.',
        { code: 'invalid_arguments' }
      );

    // Nor a Membership's (#346): its tiers, prices and trial.
    if (block.type === MEMBERSHIP_TABLE)
      throw new McpToolError(
        'A Membership’s tiers and prices are the creator’s to make and pick, in Levuche. Tell them the section is there and waits for them.',
        { code: 'invalid_arguments' }
      );

    let sell: Record<string, unknown> | null = null;
    let words: ReturnType<typeof wordsFromProduct> = {};
    let status = '';
    if (product_id !== null) {
      const api = sellerApi(ctx);
      const { item } = await ownDownload(api, site.workspaceId, product_id);
      const live = sellerLiveItem(item);
      const { types, modes } = sectionTakes(block.type);
      if (pickRefusal(live, modes))
        throw new McpToolError(
          'That free product is limited to some countries, and a free product can’t be. The creator takes the country list off it in Levuche.',
          { code: 'invalid_arguments' }
        );
      const product = live && pageProduct(live, site.workspaceId, types, modes);
      if (!product)
        throw new McpToolError(
          modes.includes('free')
            ? 'That product can’t be shown here: a Free download section shows one of this page’s own free downloads. A paid download can’t be made free, so make a new product with save_product (no product_id) and a free price.'
            : 'That product can’t be shown here: it has to be one of this page’s own downloads with a fixed price above 0 or a buyer-chosen price with a minimum. Set a download’s price with save_product; a free download stays free and shows only in a Free download section.',
          { code: 'invalid_arguments' }
        );
      sell = { ...productSell(product) };
      status = text(item.status);
      words = wordsFromProduct(block.props, product);
    }
    const props: Record<string, unknown> = { ...block.props, ...words };
    delete props.sell;
    if (sell) props.sell = sell;
    // Saved only over the version just read, as update_section does.
    const result = await store.updateBlockIf(block.id, props, block.updatedAt);
    if (!result.ok)
      throw new McpToolError(
        result.reason === 'changed'
          ? 'The section changed while you were saving. Read it again with get_page and pick again.'
          : 'That section was just removed. Call get_page for the current ones.',
        { code: result.reason === 'changed' ? 'conflict' : 'not_found' }
      );
    const actor = agentActor(ctx);
    await store.recordAgentChange(site.id, {
      pageId,
      blockId: block.id,
      blockType: block.type,
      action: 'changed',
      clientId: actor.clientId ?? 'unknown',
      userId: actor.userId,
    });
    return {
      site_id,
      section_id: block.id,
      product_id: product_id ?? null,
      ...(status ? { product_status: status } : {}),
      ...(words.title ? { title_filled: words.title } : {}),
      ...(words.detail ? { detail_filled: words.detail } : {}),
      on_sale: false,
      line: product_id
        ? 'The section shows the product in the draft. It isn’t on sale: only the creator puts it on sale and publishes, in Levuche.'
        : 'The section shows no product now.',
    };
  },
});

/** The product tools, in the Selling group. */
export const productTools = [
  listProducts,
  getProduct,
  saveProduct,
  uploadProductFile,
  prepareRelease,
  pickProductTool,
];
