'use server';

import type { Page } from '@/lib/db';
import { PART } from '@/lib/draft-saves';
import { type PageFields, pageStore } from '@/lib/page-store';
import { type PartSaved, savePart } from '@/lib/saved-part';
import { fromFirst } from '@/lib/site-action';
import {
  isPageKind,
  MAX_PAGES,
  pagePathError,
  pageStart,
  pageTitle,
  pageTitleError,
  sitePagesOn,
} from '@/lib/site-pages';
import { database, siteAction } from '@/lib/sites';
import type { EditResult } from './actions';

/*
 * What the strip of pages above the editor saves (#22): adding, naming,
 * showing, moving, copying and removing a page. Like the editor's own
 * actions, each checks through Buildbase that the signed-in creator may
 * change this site ('edit': admins and editors), and the store only ever
 * reaches the site's own workspace. Nothing here changes the live site:
 * that waits for Publish.
 */

/** Every page action takes the workspace first and refuses with `{ error }`. */
const EDIT = { workspace: fromFirst, refused: (error: string) => ({ error }) };

const GONE = 'This page is no longer on your site. Reload to see your pages.';
const FULL = `A site holds up to ${MAX_PAGES} pages. Remove one to add another.`;
const TAKEN = 'Another page or policy has this address.';
const NOT_YET = 'More pages aren’t offered yet.';

const storeOf = async (site: { workspaceId: string }) =>
  pageStore(await database(), { workspaceId: site.workspaceId });

/** Adding a page as the strip takes it: its id, or why not. */
const added = (
  saved: PartSaved<{ id: string } | 'full' | 'taken'>
): EditResult<string> => {
  if (!saved.ok) return { error: saved.changed ?? GONE };
  if (saved.value === 'full') return { error: FULL };
  if (saved.value === 'taken') return { error: TAKEN };
  return { ok: saved.value.id };
};

/** Adds a page of `kind` after the others, hidden, and gives back its id. */
export const addPage = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    kind: string,
    name: string,
    address: string
  ): Promise<EditResult<string>> => {
    if (!sitePagesOn(process.env)) return { error: NOT_YET };
    if (!isPageKind(kind)) return { error: 'Pick what kind of page it is.' };
    const title = pageTitle(name);
    const store = await storeOf(access.site);
    const path = String(address).trim();
    const problem =
      pageTitleError(title) ??
      pagePathError(path, await store.taken(access.site.id));
    if (problem) return { error: problem };
    return added(
      await savePart(access, PART.pages(), (note) =>
        store.add(
          access.site.id,
          { title, path },
          pageStart(kind, title),
          note()
        )
      )
    );
  }
);

/** Copies a page with everything on it but what it sells; gives back its id. */
export const copyPage = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    pageId: string
  ): Promise<EditResult<string>> => {
    if (!sitePagesOn(process.env)) return { error: NOT_YET };
    const store = await storeOf(access.site);
    return added(
      await savePart(access, PART.pages(), (note) => store.copy(pageId, note()))
    );
  }
);

/**
 * Saves a page's name, address and whether it's in the menu, over what the
 * screen showed (`seen`), so a teammate's change meanwhile isn't lost (#437).
 */
export const savePageSettings = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    pageId: string,
    fields: PageFields,
    seen: PageFields
  ): Promise<EditResult<Pick<Page, 'title' | 'path'>>> => {
    const store = await storeOf(access.site);
    const title = pageTitle(fields.title);
    const path = String(fields.path).trim();
    const problem =
      pageTitleError(title) ??
      // Home's address is the site's own, '' here and in the store.
      (path === '' && seen.path === ''
        ? null
        : path === seen.path
          ? null
          : pagePathError(path, await store.taken(access.site.id, pageId)));
    if (problem) return { error: problem };
    const saved = await savePart(access, PART.page(pageId), (note) =>
      store.save(
        pageId,
        { title, path, hidden: Boolean(fields.hidden) },
        {
          title: String(seen.title),
          path: String(seen.path),
          hidden: Boolean(seen.hidden),
        },
        note()
      )
    );
    if (!saved.ok) return { error: saved.changed ?? GONE };
    if (saved.value === 'taken') return { error: TAKEN };
    return { ok: { title, path } };
  }
);

/** Moves a page to `to` in the site's order, Home counted as 0. */
export const movePage = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    pageId: string,
    to: number
  ): Promise<EditResult> => {
    if (!Number.isInteger(to)) return { error: 'Pick a place for the page.' };
    const store = await storeOf(access.site);
    const saved = await savePart(access, PART.pages(), (note) =>
      store.move(pageId, to, note('always'))
    );
    return saved.ok ? { ok: true } : { error: saved.changed ?? GONE };
  }
);

/**
 * Takes a page off the site at the next publish, or puts it back. What's on
 * it stays until then, so it can come back as it was.
 */
export const setPageRemoved = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    pageId: string,
    removed: boolean
  ): Promise<EditResult> => {
    const store = await storeOf(access.site);
    const saved = await savePart(access, PART.pages(), (note) =>
      store.setRemoved(pageId, Boolean(removed), note())
    );
    if (!saved.ok) return { error: saved.changed ?? GONE };
    return saved.value === 'full' ? { error: FULL } : { ok: true };
  }
);
