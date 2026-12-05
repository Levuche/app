'use server';

import { isArrangeScreen, readArrangement } from '@/lib/arrange';
import {
  type EditorBlockType,
  isEditorBlock,
  isSellingBlock,
  type SellingBlockType,
  newBlockProps,
  savedProps,
} from '@/lib/blocks';
import { currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { type Block, MAX_BLOCKS, siteStore } from '@/lib/db';
import { readDesign } from '@/lib/design';
import { startUpload } from '@/lib/files';
import { isPageFrame } from '@/lib/page-layout';
import {
  megabytes,
  MAX_PICTURE_BYTES,
  SITE_STORAGE_BYTES,
} from '@/lib/pictures';
import { loadProducts, sellingSources } from '@/lib/selling';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import {
  type Product,
  productOf,
  sellFor,
  titleAfterPick,
} from '@/lib/selling/products';
import { sellingVisible } from '@/lib/selling/switches';
import { database, getSite, SITE_EDIT } from '@/lib/sites';

/*
 * What the page editor (#20) saves. Each action checks, through Buildbase,
 * that the signed-in creator may change this site (SITE_EDIT: admins and
 * editors), and the database only ever reaches the site's own workspace.
 */

export type EditResult<T = true> = { ok: T } | { error: string };

const NOT_ALLOWED = 'You can look at this page, but not change it.';

async function editableStore(workspaceId: string) {
  const { site, can } = await getSite(workspaceId);
  if (!can(SITE_EDIT)) return null;
  const store = siteStore(await database(), { workspaceId });
  return { site, store };
}

/**
 * Adds a block of `type` at the end of the page: one the panel offers, or
 * a selling section on a page whose selling is visible (#188), which
 * starts with no product and reads "Not on sale yet".
 */
export async function addBlock(
  workspaceId: string,
  pageId: string,
  type: string
): Promise<EditResult<Block>> {
  const edit = await editableStore(workspaceId);
  if (!edit) return { error: NOT_ALLOWED };
  const selling =
    isSellingBlock(type) && sellingVisible(edit.site, process.env);
  if (!isEditorBlock(type) && !selling)
    return { error: 'That section isn’t offered yet.' };
  const block = await edit.store.addBlock(
    pageId,
    type,
    newBlockProps(type as EditorBlockType | SellingBlockType)
  );
  return block
    ? { ok: block }
    : { error: `A page holds up to ${MAX_BLOCKS} sections.` };
}

/** What the editor says when a section changed somewhere else. */
const CHANGED_ELSEWHERE =
  'This section was changed somewhere else, so your last change wasn’t saved. Reload to see the latest.';

/**
 * Saves a block's settings, as the creator types them. `savedAt` is the
 * block's saved time the editor last saw: when the block was changed since
 * (by an AI agent or another tab), nothing is saved, so neither change is
 * lost without a word. Gives back the block's new saved time.
 */
export async function saveBlock(
  workspaceId: string,
  blockId: string,
  type: string,
  props: unknown,
  savedAt: string
): Promise<EditResult<string>> {
  const edit = await editableStore(workspaceId);
  if (!edit) return { error: NOT_ALLOWED };
  const page = await edit.store.blockPage(blockId);
  const current = page
    ? (await edit.store.blocks(page)).find((b) => b.id === blockId)
    : undefined;
  if (!current || current.type !== type || typeof savedAt !== 'string')
    return { error: 'This section is gone. Reload to see the latest.' };
  // The product stays as saved (rule 12): only pickProduct changes it.
  const saved = savedProps(type, props, current.props);
  if (!saved) return { error: 'This section holds too much to save.' };
  const result = await edit.store.updateBlockIf(blockId, saved, savedAt);
  if (result.ok) return { ok: result.updatedAt };
  return {
    error:
      result.reason === 'changed'
        ? CHANGED_ELSEWHERE
        : 'This section is gone. Reload to see the latest.',
  };
}

/** The page's products from Buildbase, as the creator's session reads them. */
async function pageProducts(workspaceId: string) {
  return loadProducts(
    sellingSources({
      serverUrl: buildbase.serverUrl,
      sessionId: await currentSessionId(),
    }),
    workspaceId
  );
}

/**
 * The page's products, for a selling section's product picker (#188):
 * null when Buildbase can't answer. Only on a page whose selling is
 * visible; an editor's cookie session only, so never an AI agent's call.
 */
export async function listProducts(
  workspaceId: string
): Promise<EditResult<Product[] | null>> {
  const edit = await editableStore(workspaceId);
  if (!edit || !sellingVisible(edit.site, process.env))
    return { error: NOT_ALLOWED };
  return { ok: await pageProducts(workspaceId) };
}

/**
 * Picks the product a selling section sells (#188), or none with a null
 * `itemId`: the one write of its `sell` (levuche-selling rule 12), by the
 * creator in the editor, never by an AI agent (whose tools and saves
 * can't set it, #193). The product must be one of this page's own, read
 * again from Buildbase now (rule 3). The section's title follows the
 * product unless the creator wrote their own; its price always comes from
 * the product and is never saved with the section. Like saveBlock, it
 * saves only when the section is as the editor last saw it (`savedAt`).
 * Gives back the section's new settings and saved time.
 */
export async function pickProduct(
  workspaceId: string,
  blockId: string,
  itemId: string | null,
  savedAt: string
): Promise<EditResult<{ props: Record<string, unknown>; updatedAt: string }>> {
  const edit = await editableStore(workspaceId);
  if (!edit || !sellingVisible(edit.site, process.env))
    return { error: NOT_ALLOWED };
  const page = await edit.store.blockPage(blockId);
  const current = page
    ? (await edit.store.blocks(page)).find((b) => b.id === blockId)
    : undefined;
  if (!current || !isSellingBlock(current.type) || typeof savedAt !== 'string')
    return { error: 'This section is gone. Reload to see the latest.' };
  const words = CREATOR_SELLING_WORDS.saleCard;
  let props: Record<string, unknown>;
  if (itemId === null) {
    props = { ...current.props };
    delete props.sell;
  } else {
    if (typeof itemId !== 'string') return { error: words.picker.failed };
    const products = await pageProducts(workspaceId);
    if (!products)
      return { error: CREATOR_SELLING_WORDS.publish.cantCheck.line };
    const picked = products.find((one) => one.itemId === itemId);
    if (!picked) return { error: words.picker.notThisPages };
    props = {
      ...current.props,
      title: titleAfterPick(
        current.props.title,
        productOf(current.props.sell, products),
        picked
      ),
      sell: sellFor(picked),
    };
  }
  const saved = savedProps(current.type, props);
  if (!saved) return { error: words.picker.failed };
  const result = await edit.store.updateBlockIf(blockId, saved, savedAt);
  if (result.ok) return { ok: { props: saved, updatedAt: result.updatedAt } };
  return {
    error:
      result.reason === 'changed'
        ? CHANGED_ELSEWHERE
        : 'This section is gone. Reload to see the latest.',
  };
}

/** Takes a block off the page. */
export async function removeBlock(
  workspaceId: string,
  blockId: string
): Promise<EditResult> {
  const edit = await editableStore(workspaceId);
  if (!edit) return { error: NOT_ALLOWED };
  return (await edit.store.removeBlock(blockId))
    ? { ok: true }
    : { error: 'This section is gone. Reload to see the latest.' };
}

/** Moves a block to `to` in the page's reading order. */
export async function moveBlock(
  workspaceId: string,
  blockId: string,
  to: number
): Promise<EditResult> {
  const edit = await editableStore(workspaceId);
  if (!edit) return { error: NOT_ALLOWED };
  if (!Number.isInteger(to)) return { error: 'Pick a place on the page.' };
  return (await edit.store.moveBlock(blockId, to))
    ? { ok: true }
    : { error: 'This section is gone. Reload to see the latest.' };
}

/**
 * Saves where the page's sections sit on one screen (#9), as arranged in
 * the editor, or with null goes back to the grid's starting arrangement.
 * Only places for the page's own sections, inside the grid, are kept.
 */
export async function saveLayout(
  workspaceId: string,
  pageId: string,
  screen: string,
  items: unknown
): Promise<EditResult> {
  const edit = await editableStore(workspaceId);
  if (!edit) return { error: NOT_ALLOWED };
  if (!isArrangeScreen(screen)) return { error: 'Pick a screen to arrange.' };
  let places = null;
  if (items !== null) {
    const ids = (await edit.store.blocks(pageId)).map((block) => block.id);
    places = readArrangement(items, ids);
    if (!places)
      return {
        error:
          'That arrangement has a section that’s gone. Reload to see the latest.',
      };
  }
  return (await edit.store.saveLayout(pageId, screen, places))
    ? { ok: true }
    : { error: 'This page is gone. Reload to see the latest.' };
}

const UPLOAD_ERRORS = {
  'wrong-type':
    'This picture’s type can’t be used. Use a JPEG, PNG or WebP picture.',
  'too-big': `This picture is too big. Use one under ${megabytes(MAX_PICTURE_BYTES)}.`,
  full: `Your page’s ${megabytes(SITE_STORAGE_BYTES)} of pictures is full. Take out pictures you don’t use and publish, then try again.`,
};

/**
 * An address to send one picture to (#24), for ten minutes, once the type,
 * size and the site's storage have been checked. The picture then goes
 * straight from the browser to src/app/api/uploads/[token]/route.ts.
 */
export async function startPictureUpload(
  workspaceId: string,
  picture: { type: string; bytes: number }
): Promise<EditResult<{ address: string }>> {
  const edit = await editableStore(workspaceId);
  if (!edit) return { error: NOT_ALLOWED };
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

/**
 * Saves the page's design from the Design tab (#3): a look, its colours and
 * font. Only what readDesign keeps is saved, so nothing else reaches CSS.
 */
export async function saveDesign(
  workspaceId: string,
  design: unknown
): Promise<EditResult> {
  const edit = await editableStore(workspaceId);
  if (!edit) return { error: NOT_ALLOWED };
  const saved = await edit.store.setTheme(edit.site.id, readDesign(design));
  return saved ? { ok: true } : { error: 'This page can’t be changed now.' };
}

/** Saves how the page is laid out on bigger screens: beside or one column. */
export async function savePageFrame(
  workspaceId: string,
  pageId: string,
  frame: string
): Promise<EditResult> {
  const edit = await editableStore(workspaceId);
  if (!edit) return { error: NOT_ALLOWED };
  if (!isPageFrame(frame)) return { error: 'That layout isn’t offered.' };
  const saved = await edit.store.updatePage(pageId, { frame });
  return saved
    ? { ok: true }
    : { error: 'This page is gone. Reload to see the latest.' };
}
