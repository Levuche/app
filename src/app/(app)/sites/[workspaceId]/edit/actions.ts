'use server';

import { isArrangeScreen, readArrangement } from '@/lib/arrange';
import {
  isEditorBlock,
  isSellingBlock,
  takesProduct,
  keepAppOwned,
  newBlockProps,
  saveProblem,
  savedProps,
} from '@/lib/blocks';
import { currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { SITE_EDIT } from '@/lib/permissions';
import { sellingSources } from '@/lib/selling';
import {
  type PageProduct,
  pageProduct,
  pageProducts,
  pickRefusal,
  type PickRefusal,
  productSell,
  SECTION_ITEM_TYPES,
  SECTION_PRICE_MODES,
  sectionTakes,
  type UnlistedProduct,
  unlistedProduct,
  wordsFromProduct,
} from '@/lib/selling/products';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { withoutKey } from '@/lib/section-keys';
import { sellingVisible } from '@/lib/selling/switches';
import {
  loadSaleCard,
  type SaleCardLoaded,
} from '@/lib/selling/sale-card-load';
import { buildbaseSellerItems, draftCheck } from '@/lib/selling/seller-items';
import { type Block, MAX_BLOCKS, siteStore } from '@/lib/db';
import { readDesign, sameDesign } from '@/lib/design';
import { sameJson } from '@/lib/same-json';
import { MAX_CLIP_BYTES } from '@/lib/clips';
import { startUpload } from '@/lib/files';
import { isPageFrame } from '@/lib/page-layout';
import {
  megabytes,
  MAX_PICTURE_BYTES,
  SITE_STORAGE_BYTES,
} from '@/lib/pictures';
import {
  ANSWERS_MANAGE,
  formWebhookChanged,
  WEBHOOK_NOT_ALLOWED,
} from '@/lib/forms';
import { PART } from '@/lib/draft-saves';
import { type PartSaved, savePart } from '@/lib/saved-part';
import { fromFirst } from '@/lib/site-action';
import { database, siteAction } from '@/lib/sites';
import { KEPT_VERSIONS } from '@/lib/versions-kept';

/*
 * What the page editor (#20) saves. Each action checks, through Buildbase,
 * that the signed-in creator may change this site (SITE_EDIT: admins and
 * editors), and the database only ever reaches the site's own workspace.
 */

export type EditResult<T = true> = { ok: T } | { error: string };

/** Every editor action takes the page first and refuses with `{ error }`. */
const EDIT = { workspace: fromFirst, refused: (error: string) => ({ error }) };
/** The same for one that only reads, which a guest may too (#1275). */
const READ = { ...EDIT, guest: 'may' } as const;

/**
 * savePart's answer as the editor takes it: the saved value, or why not,
 * naming who changed the part meanwhile (#437), or `gone` when it's gone.
 */
const answer = <T>(saved: PartSaved<T>, gone: string): EditResult<T> =>
  saved.ok ? { ok: saved.value } : { error: saved.changed ?? gone };

/** The page's store, for an action the guard let through. */
const editing = async (site: { id: string; workspaceId: string }) => ({
  site,
  store: siteStore(await database(), { workspaceId: site.workspaceId }),
});

/**
 * Adds a block of `type` at the end of the page, or at `at` in its reading
 * order, with `props` when it's a copy, comes from a pasted link or is put
 * back: one save, so the section is there filled in and in its place, or
 * not at all (#1184).
 */
export const addBlock = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    pageId: string,
    type: string,
    props?: unknown,
    at?: number
  ): Promise<EditResult<Block>> => {
    const edit = await editing(access.site);
    // A selling section only on a page whose selling is visible (#188), as
    // Add a section lists it.
    const selling =
      isSellingBlock(type) && sellingVisible(access.site, process.env);
    if (
      (!isEditorBlock(type) && !selling) ||
      withoutKey(process.env).includes(type)
    )
      return { error: 'That section isn’t offered yet.' };
    if (at !== undefined && !Number.isInteger(at))
      return { error: 'Pick a place on the page.' };
    const fresh = newBlockProps(type);
    let saved = fresh;
    if (props !== undefined) {
      const typed = savedProps(type, props);
      if (!typed) return { error: saveProblem(type, props) };
      // What the app owns (the product a selling section sells) starts as a
      // new section's, as saveBlock keeps it (#188, rule 12).
      saved = keepAppOwned(type, typed, fresh);
      // Answers sent on to a webhook leave Levuche: owner and admins only.
      if (formWebhookChanged(type, fresh, saved) && !access.can(ANSWERS_MANAGE))
        return { error: WEBHOOK_NOT_ALLOWED };
    }
    return answer(
      await savePart(access, PART.order(pageId), (note) =>
        edit.store.addBlock(pageId, type, saved, at, note())
      ),
      `A page holds up to ${MAX_BLOCKS} sections.`
    );
  }
);

/**
 * Saves a block's settings, as the creator types them. `savedAt` is the
 * block's saved time the editor last saw: when the block was changed since
 * (by an AI agent or another tab), nothing is saved, so neither change is
 * lost without a word. Gives back the block's new saved time.
 */
export const saveBlock = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    blockId: string,
    type: string,
    props: unknown,
    savedAt: string
  ): Promise<EditResult<string>> => {
    const { site, can } = access;
    const edit = await editing(site);
    const typed = savedProps(type, props);
    if (!typed) return { error: saveProblem(type, props) };
    const current = await edit.store.block(blockId);
    if (!current || current.type !== type || typeof savedAt !== 'string')
      return { error: 'This section is gone. Reload to see the latest.' };
    // The product it sells stays as picked (#188, rule 12): only pickProduct
    // changes it.
    const saved = keepAppOwned(type, typed, current.props);
    // Answers sent on to a webhook leave Levuche: owner and admins only.
    if (formWebhookChanged(type, current.props, saved) && !can(ANSWERS_MANAGE))
      return { error: WEBHOOK_NOT_ALLOWED };
    const result = await savePart(access, PART.block(blockId), async (note) => {
      const done = await edit.store.updateBlockIf(
        blockId,
        saved,
        savedAt,
        note()
      );
      return done.ok ? done.updatedAt : done.reason === 'changed' && 'changed';
    });
    return answer(result, 'This section is gone. Reload to see the latest.');
  }
);

/** Takes a block off the page. */
export const removeBlock = siteAction(
  'edit',
  EDIT,
  async (access, workspaceId: string, blockId: string): Promise<EditResult> => {
    const edit = await editing(access.site);
    return answer(
      await savePart(access, PART.block(blockId), (note) =>
        edit.store.removeBlock(blockId, note())
      ),
      'This section is gone. Reload to see the latest.'
    );
  }
);

/** Moves a block to `to` in the page's reading order. */
export const moveBlock = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    blockId: string,
    to: number
  ): Promise<EditResult> => {
    const edit = await editing(access.site);
    if (!Number.isInteger(to)) return { error: 'Pick a place on the page.' };
    const order = await edit.store.blockOrder(blockId);
    if (!order)
      return { error: 'This section is gone. Reload to see the latest.' };
    return answer(
      await savePart(access, PART.order(order.pageId), (note) =>
        edit.store.moveBlock(blockId, to, { order, note: note('always') })
      ),
      'This section is gone. Reload to see the latest.'
    );
  }
);

/** Just where each section sits, to compare two arrangements by. */
const placesOf = (value: unknown) =>
  Array.isArray(value)
    ? value.map((place: Record<string, unknown>) => {
        const { i, x, y, w, h } = place ?? {};
        return { i, x, y, w, h };
      })
    : null;

/**
 * Saves where the page's sections sit on one screen (#9), as arranged in
 * the editor, or with null goes back to the grid's starting arrangement.
 * Only places for the page's own sections, inside the grid, are kept.
 */
export const saveLayout = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    pageId: string,
    screen: string,
    items: unknown,
    seen: unknown
  ): Promise<EditResult> => {
    const edit = await editing(access.site);
    if (!isArrangeScreen(screen)) return { error: 'Pick a screen to arrange.' };
    // Read together: the page's sections, to check the places against, and
    // the arrangement the save may replace.
    const [blocks, stored] = await Promise.all([
      items === null ? [] : edit.store.blocks(pageId),
      edit.store.savedLayout(pageId, screen),
    ]);
    let places = null;
    if (items !== null) {
      const ids = blocks.map((block) => block.id);
      places = readArrangement(items, ids);
      if (!places)
        return {
          error:
            'That arrangement has a section that’s gone. Reload to see the latest.',
        };
    }
    const saved = await savePart(
      access,
      PART.arrangement(pageId, screen),
      async () =>
        sameJson(placesOf(stored && JSON.parse(stored)), placesOf(seen))
          ? edit.store.saveLayout(pageId, screen, places, stored)
          : 'changed'
    );
    return answer(saved, 'This page is gone. Reload to see the latest.');
  }
);

const UPLOAD_ERRORS = {
  'wrong-type':
    'This picture’s type can’t be used. Use a JPEG, PNG or WebP picture.',
  'too-big': `This picture is too big. Use one under ${megabytes(MAX_PICTURE_BYTES)}.`,
  full: `Your page’s ${megabytes(SITE_STORAGE_BYTES)} of pictures is full. Take out pictures you don’t use and publish, then try again. Pictures your last ${KEPT_VERSIONS} versions use stay until newer versions replace them.`,
};

/**
 * An address to send one picture to (#24), for ten minutes, once the type,
 * size and the site's storage have been checked. The picture then goes
 * straight from the browser to src/app/api/uploads/[token]/route.ts.
 */
export const startPictureUpload = siteAction(
  'edit',
  EDIT,
  async (
    { site },
    workspaceId: string,
    picture: { type: string; bytes: number }
  ): Promise<EditResult<{ address: string }>> => {
    const edit = await editing(site);
    const user = await requireUser();
    const started = await startUpload(await database(), {
      siteId: edit.site.id,
      type: picture?.type,
      bytes: picture?.bytes,
      by: user.id,
    });
    if ('error' in started) return { error: UPLOAD_ERRORS[started.error] };
    return { ok: { address: `/api/uploads/${started.token}` } };
  }
);

const CLIP_UPLOAD_ERRORS = {
  'wrong-type': 'This clip’s type can’t be used. Use an MP4 or WebM video.',
  'too-big': `This clip is too big. Use one under ${megabytes(MAX_CLIP_BYTES)}.`,
  full: `Your page’s ${megabytes(SITE_STORAGE_BYTES)} of pictures and clips is full. Take out ones you don’t use and publish, then try again. Ones your last ${KEPT_VERSIONS} versions use stay until newer versions replace them.`,
};

/**
 * An address to send one clip for a video background to (app#999), as
 * startPictureUpload gives one for a picture. The server reads the clip
 * again when it arrives, for its type, length and size (clips.ts).
 */
export const startClipUpload = siteAction(
  'edit',
  EDIT,
  async (
    { site },
    workspaceId: string,
    clip: { type: string; bytes: number }
  ): Promise<EditResult<{ address: string }>> => {
    const edit = await editing(site);
    const user = await requireUser();
    const started = await startUpload(await database(), {
      siteId: edit.site.id,
      type: clip?.type,
      bytes: clip?.bytes,
      by: user.id,
      clip: true,
    });
    if ('error' in started) return { error: CLIP_UPLOAD_ERRORS[started.error] };
    return { ok: { address: `/api/uploads/${started.token}` } };
  }
);

/**
 * Saves the page's design from the Design tab (#3): a look, its colours and
 * font. Only what readDesign keeps is saved, so nothing else reaches CSS.
 * `seen` is the design the screen last knew was saved: when another tab or
 * an AI agent saved a different one meanwhile, nothing changes (#437).
 */
export const saveDesign = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    design: unknown,
    seen: unknown
  ): Promise<EditResult> => {
    const edit = await editing(access.site);
    const saved = await savePart(access, PART.design(), async () => {
      const stored = await edit.store.savedTheme(edit.site.id);
      if (stored === null) return false;
      return sameDesign(JSON.parse(stored), seen)
        ? edit.store.setTheme(edit.site.id, readDesign(design), stored)
        : 'changed';
    });
    return answer(saved, 'This page can’t be changed now.');
  }
);

/**
 * Saves how the page is laid out on bigger screens: beside or one column,
 * only over the layout the editor showed (`seen`, #437).
 */
export const savePageFrame = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    pageId: string,
    frame: string,
    seen: string
  ): Promise<EditResult> => {
    const edit = await editing(access.site);
    if (!isPageFrame(frame) || !isPageFrame(seen))
      return { error: 'That layout isn’t offered.' };
    return answer(
      await savePart(access, PART.frame(pageId), () =>
        edit.store.setFrame(pageId, frame, seen)
      ),
      'This page is gone. Reload to see the latest.'
    );
  }
);

/** The picker's answer: the products a selling section can sell. */
export type ProductsResult =
  | {
      ok: PageProduct[];
      /** The picked product, when the list can't offer it (#1039). */
      unlisted?: UnlistedProduct | null;
    }
  | { error: string; cantCheck?: true };

/** An item id as Buildbase writes one: never a path or a query. */
const ITEM_ID = /^[A-Za-z0-9_-]{1,64}$/;
const GONE = 'This section is gone. Reload to see the latest.';
const CANT_CHECK = 'Can’t check your products right now. Try again.';

/** The Buildbase reads, as the signed-in creator. */
const productSources = async () =>
  sellingSources({
    serverUrl: buildbase.serverUrl,
    sessionId: await currentSessionId(),
  });

/** What a selling section's own checks are given: the signed-in access. */
type SellAccess = Parameters<Parameters<typeof siteAction>[2]>[0];

/**
 * The products of the types a section takes, as the picker lists them,
 * and the picked product when the list can't offer it (#1039).
 */
async function productsFor(
  access: SellAccess,
  type: string,
  picked?: string | null
): Promise<ProductsResult> {
  if (!takesProduct(type) || !sellingVisible(access.site, process.env))
    return { error: 'That section isn’t offered yet.' };
  let ok: PageProduct[];
  try {
    const items = await (await productSources()).items(access.site.workspaceId);
    ok = pageProducts(
      items,
      access.site.workspaceId,
      SECTION_ITEM_TYPES[type],
      SECTION_PRICE_MODES[type]
    );
  } catch {
    return { error: CANT_CHECK, cantCheck: true };
  }
  // The picked product isn't one the list offers: a draft, or one off
  // sale. Read as its seller, so the picker can name it (#1039). Its
  // name is all this adds; a read that fails leaves the plain words.
  if (
    typeof picked !== 'string' ||
    !ITEM_ID.test(picked) ||
    ok.some((one) => one.id === picked)
  )
    return { ok };
  try {
    const item = await buildbaseSellerItems({
      serverUrl: buildbase.serverUrl,
      sessionId: await currentSessionId(),
    }).get(access.site.workspaceId, picked);
    return { ok, unlisted: unlistedProduct(item) };
  } catch {
    return { ok, unlisted: null };
  }
}

/**
 * The products a selling section of this page can sell (#188): the
 * workspace's own published items of the types the section takes. Only
 * for someone who may put things on sale (`sell`: owner and admins) on a
 * page whose selling is visible.
 */
export const listProducts = siteAction(
  'sell',
  READ,
  async (
    access,
    workspaceId: string,
    type: string,
    picked?: string | null
  ): Promise<ProductsResult> => productsFor(access, type, picked)
);

/**
 * Picks the product a selling section sells, or takes it off (`itemId`
 * null), writing its `sell` ref (#188). The item is read again from
 * Buildbase, never taken from the browser: it has to be this workspace's
 * own, of a type the section takes, with a fixed price. Nothing goes on
 * sale here: that's Put on sale (#189) and Publish. Owner and admins only
 * (`sell` and `edit`), and never an AI agent (#193), who has no cookie
 * session for a server action. A section with no title yet takes the
 * product's, and one with no line under it the product's summary (#1038).
 * Gives back the block's new saved time, its `sell` and the words it
 * filled, if any, so the editor's next save isn't refused.
 */
export const pickProduct = siteAction(
  'sell',
  EDIT,
  async (
    access,
    workspaceId: string,
    blockId: string,
    itemId: string | null,
    savedAt: string
  ): Promise<
    EditResult<{
      updatedAt: string;
      sell: Record<string, unknown> | null;
      title?: string;
      detail?: string;
    }>
  > => {
    if (!access.can(SITE_EDIT))
      return { error: 'Only someone who can change the page can do that.' };
    if (!sellingVisible(access.site, process.env))
      return { error: 'That section isn’t offered yet.' };
    if (
      typeof savedAt !== 'string' ||
      (itemId !== null && typeof itemId !== 'string')
    )
      return { error: GONE };
    const edit = await editing(access.site);
    const current = await edit.store.block(blockId);
    if (!current || !takesProduct(current.type)) return { error: GONE };
    let sell: Record<string, unknown> | null = null;
    let words: ReturnType<typeof wordsFromProduct> = {};
    if (itemId !== null) {
      let product: PageProduct | null;
      let refused: PickRefusal | null;
      try {
        const item = await (await productSources()).item(itemId);
        const { types, modes } = sectionTakes(current.type);
        product = pageProduct(item, access.site.workspaceId, types, modes);
        refused = pickRefusal(item, modes);
      } catch {
        return { error: CANT_CHECK };
      }
      // A free item with buyer countries: Buildbase refuses its claims
      // (#365, decision 7).
      if (refused)
        return { error: CREATOR_SELLING_WORDS.saleCard.picker.freeCountries };
      if (!product)
        return { error: 'That product can’t be sold here. Pick another.' };
      sell = { ...productSell(product) };
      words = wordsFromProduct(current.props, product);
    }
    const props: Record<string, unknown> = { ...current.props, ...words };
    delete props.sell;
    if (sell) props.sell = sell;
    const result = await savePart(access, PART.block(blockId), async (note) => {
      const done = await edit.store.updateBlockIf(
        blockId,
        props,
        savedAt,
        note()
      );
      return done.ok ? done.updatedAt : done.reason === 'changed' && 'changed';
    });
    const saved = answer(result, GONE);
    return 'ok' in saved
      ? { ok: { updatedAt: saved.ok, sell, ...words } }
      : saved;
  }
);

/** A section's sale card, read as readSaleCard reads it. */
async function saleCardFor(
  access: SellAccess,
  blockId: string
): Promise<SaleCardLoaded | { error: string }> {
  if (!sellingVisible(access.site, process.env))
    return { error: 'That section isn’t offered yet.' };
  const edit = await editing(access.site);
  const block = await edit.store.block(blockId);
  if (!block || !takesProduct(block.type)) return { error: GONE };
  return loadSaleCard({
    db: await database(),
    workspaceId: access.site.workspaceId,
    siteId: access.site.id,
    block,
    sources: await productSources(),
    isDraft: draftCheck(
      buildbaseSellerItems({
        serverUrl: buildbase.serverUrl,
        sessionId: await currentSessionId(),
      }),
      access.site.workspaceId
    ),
    env: process.env,
  });
}

/**
 * A selling section's sale card (#189): its product and price now, the fee
 * lines, the Seller terms version in effect and whether its Put on sale
 * press still holds. Read again after a new pick; the press itself goes
 * to POST /api/sites/[workspaceId]/sale-card, which works all of this out
 * again. Owner and admins only (`sell`), as Put on sale is theirs.
 */
export const readSaleCard = siteAction(
  'sell',
  READ,
  async (
    access,
    workspaceId: string,
    blockId: string
  ): Promise<SaleCardLoaded | { error: string }> => saleCardFor(access, blockId)
);

/** A selling section's panel as readSellingPanel reads it. */
export type SellingPanelRead = {
  products: ProductsResult;
  card: SaleCardLoaded | { error: string } | null;
};

/**
 * A selling section's panel when it opens (#1280): its product list and,
 * when it has a product, its sale card, read side by side in one call.
 * Two server actions from one page run one after the other, so the panel
 * waited for both in turn and showed its loading line twice.
 */
export const readSellingPanel = siteAction(
  'sell',
  READ,
  async (
    access,
    workspaceId: string,
    type: string,
    blockId: string,
    picked: string | null
  ): Promise<SellingPanelRead | { error: string }> => {
    const [products, card] = await Promise.all([
      productsFor(access, type, picked),
      picked ? saleCardFor(access, blockId) : Promise.resolve(null),
    ]);
    return { products, card };
  }
);
