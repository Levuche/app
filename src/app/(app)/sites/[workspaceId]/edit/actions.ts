'use server';

import { savedProps, isEditorBlock, newBlockProps } from '@/lib/blocks';
import { requireUser } from '@/lib/buildbase';
import { type Block, MAX_BLOCKS, siteStore } from '@/lib/db';
import { readDesign } from '@/lib/design';
import { fileUrl, keepPicture, startUpload } from '@/lib/files';
import {
  canFetchLink,
  fetchLinkPage,
  fetchLinkPicture,
  readLinkDetails,
} from '@/lib/link-details';
import { isPageFrame } from '@/lib/page-layout';
import {
  megabytes,
  MAX_PICTURE_BYTES,
  SITE_STORAGE_BYTES,
} from '@/lib/pictures';
import { linkReadsUsedUp } from '@/lib/rate-limit';
import { appUrl } from '@/lib/site';
import { database, fileBucket, getSite, SITE_EDIT } from '@/lib/sites';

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

/** Adds a block of `type` at the end of the page. */
export async function addBlock(
  workspaceId: string,
  pageId: string,
  type: string
): Promise<EditResult<Block>> {
  const edit = await editableStore(workspaceId);
  if (!edit) return { error: NOT_ALLOWED };
  if (!isEditorBlock(type)) return { error: 'That section isn’t offered yet.' };
  const block = await edit.store.addBlock(pageId, type, newBlockProps(type));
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
  const saved = savedProps(type, props);
  if (!saved) return { error: 'This section holds too much to save.' };
  const page = await edit.store.blockPage(blockId);
  const current = page
    ? (await edit.store.blocks(page)).find((b) => b.id === blockId)
    : undefined;
  if (!current || current.type !== type || typeof savedAt !== 'string')
    return { error: 'This section is gone. Reload to see the latest.' };
  const result = await edit.store.updateBlockIf(blockId, saved, savedAt);
  if (result.ok) return { ok: result.updatedAt };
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

/** What a link card can be filled in with, read from its page (#5). */
export type LinkCardDetails = {
  title?: string;
  detail?: string;
  image?: string;
  imageAlt?: string;
  favicon?: string;
};

/**
 * Reads the page a link card points to (#5): its title, description,
 * preview picture and icon. The pictures are copied into the site's own
 * pictures, so the live page never loads from the other site. Anything that
 * can't be read is left out; the card keeps what the creator gave it.
 */
export async function readLinkCard(
  workspaceId: string,
  link: string
): Promise<EditResult<LinkCardDetails>> {
  const edit = await editableStore(workspaceId);
  if (!edit) return { error: NOT_ALLOWED };
  if (typeof link !== 'string' || !canFetchLink(link))
    return { error: 'That link’s page can’t be read.' };
  const user = await requireUser();
  if (await linkReadsUsedUp(user.id))
    return {
      error: 'Too many links read at once. Wait a minute and try again.',
    };

  const page = await fetchLinkPage(link);
  if (!page) return { error: 'That link’s page couldn’t be read.' };
  const read = readLinkDetails(page.html, page.url);

  const db = await database();
  const bucket = await fileBucket();
  const keep = async (address: string | undefined) => {
    if (!address) return undefined;
    const bytes = await fetchLinkPicture(address, MAX_PICTURE_BYTES);
    if (!bytes) return undefined;
    const kept = await keepPicture(db, bucket, {
      siteId: edit.site.id,
      by: user.id,
      bytes,
    });
    return 'file' in kept ? fileUrl(appUrl, kept.file.id) : undefined;
  };
  const [image, favicon] = await Promise.all([
    keep(read.image),
    keep(read.icon),
  ]);
  return {
    ok: {
      title: read.title,
      detail: read.detail,
      image,
      imageAlt: image ? read.imageAlt : undefined,
      favicon,
    },
  };
}
