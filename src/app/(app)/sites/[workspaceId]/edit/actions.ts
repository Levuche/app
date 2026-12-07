'use server';

import { isArrangeScreen, readArrangement } from '@/lib/arrange';
import {
  isEditorBlock,
  newBlockProps,
  saveProblem,
  savedProps,
} from '@/lib/blocks';
import { requireUser } from '@/lib/buildbase';
import { type Block, MAX_BLOCKS, siteStore } from '@/lib/db';
import { readDesign, sameDesign } from '@/lib/design';
import { sameJson } from '@/lib/same-json';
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

/*
 * What the page editor (#20) saves. Each action checks, through Buildbase,
 * that the signed-in creator may change this site (SITE_EDIT: admins and
 * editors), and the database only ever reaches the site's own workspace.
 */

export type EditResult<T = true> = { ok: T } | { error: string };

/** Every editor action takes the page first and refuses with `{ error }`. */
const EDIT = { workspace: fromFirst, refused: (error: string) => ({ error }) };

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

/** Adds a block of `type` at the end of the page. */
export const addBlock = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    pageId: string,
    type: string
  ): Promise<EditResult<Block>> => {
    const edit = await editing(access.site);
    if (!isEditorBlock(type))
      return { error: 'That section isn’t offered yet.' };
    return answer(
      await savePart(access, PART.order(pageId), () =>
        edit.store.addBlock(pageId, type, newBlockProps(type))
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
    const saved = savedProps(type, props);
    if (!saved) return { error: saveProblem(type, props) };
    const page = await edit.store.blockPage(blockId);
    const current = page
      ? (await edit.store.blocks(page)).find((b) => b.id === blockId)
      : undefined;
    if (!current || current.type !== type || typeof savedAt !== 'string')
      return { error: 'This section is gone. Reload to see the latest.' };
    // Answers sent on to a webhook leave Levuche: owner and admins only.
    if (formWebhookChanged(type, current.props, saved) && !can(ANSWERS_MANAGE))
      return { error: WEBHOOK_NOT_ALLOWED };
    const result = await savePart(access, PART.block(blockId), async () => {
      const done = await edit.store.updateBlockIf(blockId, saved, savedAt);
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
      await savePart(access, PART.block(blockId), () =>
        edit.store.removeBlock(blockId)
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
    const page = await edit.store.blockPage(blockId);
    if (!page)
      return { error: 'This section is gone. Reload to see the latest.' };
    return answer(
      await savePart(access, PART.order(page), () =>
        edit.store.moveBlock(blockId, to)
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
    const saved = await savePart(
      access,
      PART.arrangement(pageId, screen),
      async () => {
        const stored = await edit.store.savedLayout(pageId, screen);
        return sameJson(placesOf(stored && JSON.parse(stored)), placesOf(seen))
          ? edit.store.saveLayout(pageId, screen, places, stored)
          : 'changed';
      }
    );
    return answer(saved, 'This page is gone. Reload to see the latest.');
  }
);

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
