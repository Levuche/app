'use server';

import { redirect } from 'next/navigation';
import { GRID_SCREENS } from '@levuche/ui';
import { referralFrom } from '@/lib/affiliate-referral';
import { bb, requireUser } from '@/lib/buildbase';
import { logWorkspaceRefusal } from '@/lib/workspace-refusal';
import { siteStore } from '@/lib/db';
import { readDesign } from '@/lib/design';
import {
  exampleFrom,
  exampleStartFrom,
  exampleArrangement,
  siteStart,
  type ExampleStart,
  type SiteStart,
} from '@/lib/example-start';
import { DEFAULT_PAGE_FRAME } from '@/lib/page-layout';
import { handleProblem, siteAddress } from '@/lib/handle';
import { inspiredLook } from '@/lib/inspired-look';
import { inspiredSource, inspiredStartFrom, likeFrom } from '@/lib/inspired';
import { isSellingBlock } from '@/lib/blocks';
import { copyableShowcase, copyShowcase } from '@/lib/showcase-copy';
import { database, fileBucket } from '@/lib/sites';
import { type StartingLayoutId, startingLayout } from '@/lib/starter';

export interface NewSiteState {
  name: string;
  handle: string;
  layout: StartingLayoutId;
  /** From an example: a copy of it, or its look only (#582). */
  start?: ExampleStart;
  error?: string;
}

/**
 * Makes a site: a Buildbase workspace named after it, then its row, handle
 * and home page, with the starting layout they picked, in the database.
 * From an example (the form's `example`, #171), the home page starts as a
 * copy of it (its sections with their sample content, its theme, one
 * column), or with the form's `start` 'look', its theme over the usual
 * first sections (#582). With the form's `like` (#8), a live page's
 * look goes over the starting layout (unless `inspiredStart` is 'fresh'),
 * and the new page records
 * which page it started from. With the form's `showcase`, a permanent
 * showcase's share link, the home page is an exact copy of it, pictures
 * included (showcase-copy.ts). The affiliate code the browser kept (`ref`,
 * `refAt`) is recorded on the new page. If the handle is taken, the workspace is deleted again, so
 * a workspace never stands without its site.
 */
export async function createSite(
  _: NewSiteState,
  form: FormData
): Promise<NewSiteState> {
  const user = await requireUser();
  const name = String(form.get('name') ?? '').trim();
  const handle = String(form.get('handle') ?? '')
    .trim()
    .toLowerCase();
  const layout = startingLayout(form.get('layout'));
  const how = exampleStartFrom(form.get('start'));
  const typed = { name, handle, layout, start: how };
  if (!name || name.length > 60)
    return { ...typed, error: 'Give your page a name of up to 60 characters.' };
  const problem = handleProblem(handle);
  if (problem) return { ...typed, error: problem };

  let workspaceId: string;
  try {
    workspaceId = (await bb.workspace.create({ name }))._id;
  } catch (error) {
    const { status, code } = error as { status?: number; code?: string };
    if (status === 402 || status === 403) logWorkspaceRefusal('new', error);
    if (status === 409)
      return {
        ...typed,
        error:
          code === 'BUSY'
            ? 'Your last page is still being made. Try again in a moment.'
            : 'You already have a page with that name. Pick another.',
      };
    if (status === 402 || status === 403)
      return {
        ...typed,
        error: "You've made as many pages as your account allows.",
      };
    throw error;
  }

  const example = exampleFrom(form.get('example'));
  const db = await database();
  // A permanent showcase's share link (owner, 9 Dec 2026): an exact copy
  // of it, never with an example or another page's look.
  const showcase = example
    ? null
    : await copyableShowcase(db, form.get('showcase'));
  const start: SiteStart = showcase
    ? { blocks: [] }
    : siteStart(name, example, layout, how);
  // Another creator's live page, read as anyone sees it; never with an example.
  const liked = example || showcase ? undefined : likeFrom(form.get('like'));
  const source = liked ? await inspiredSource(db, liked) : null;
  const store = siteStore(db, { workspaceId });
  const site = await store
    .create(handle, start.blocks)
    .catch(async (error: unknown) => {
      await bb.workspace.delete(workspaceId);
      throw error;
    });
  if (!site) {
    await bb.workspace.delete(workspaceId);
    return { ...typed, error: `${siteAddress(handle)} is taken. Try another.` };
  }
  if (showcase)
    await copyShowcase(db, await fileBucket(), store, {
      source: showcase,
      siteId: site.id,
      by: user.id,
      isSelling: isSellingBlock,
    });
  // The example's look, read as the Brand tab saves one.
  if (start.theme) await store.setTheme(site.id, readDesign(start.theme));
  // From a live page's badge (#8): its look, unless they chose fresh, and
  // which page it was, either way.
  if (source) {
    if (inspiredStartFrom(form.get('inspiredStart')) === 'look')
      await store.setTheme(site.id, inspiredLook(source.theme));
    await store.setInspiredBy(site.id, source.siteId);
  }
  // The affiliate whose link brought the creator here, as their browser
  // kept it: recorded for the affiliate program, never shown.
  const referral = referralFrom(form.get('ref'), form.get('refAt'));
  if (referral) await store.setReferral(site.id, referral);
  // Their own affiliate code, if they've joined, on the new page's badge:
  // they made the workspace, so they own it. Kept in D1 from Buildbase's
  // answer to their session (src/lib/my-affiliate.ts), never from the form.
  await store.takeBadgeRef(site.id, user.id);
  // A copy of an example is one column, as levuche.com draws it; a page of
  // tiles keeps the usual frame and takes the example's arrangement.
  if (start.copied) {
    const home = (await store.pages(site.id)).find((page) => page.isHome);
    if (home && start.frame && start.frame !== DEFAULT_PAGE_FRAME)
      await store.setFrame(home.id, start.frame, home.frame);
    const arranged =
      home && exampleArrangement(start.copied, await store.blocks(home.id));
    if (home && arranged)
      for (const screen of GRID_SCREENS)
        await store.saveLayout(home.id, screen, arranged[screen]);
  }
  // A new page asks for its look first (#18), on the Brand tab's own
  // controls, then goes on to the editor and its setup strip.
  redirect(`/sites/${workspaceId}/brand?start=1`);
}
