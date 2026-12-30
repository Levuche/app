'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { GRID_SCREENS } from '@levuche/ui';
import { referralFrom } from '@/lib/affiliate-referral';
import { appLanguage, LANGUAGE_COOKIE } from '@/lib/app-words/say';
import { bbWrites, requireUser } from '@/lib/buildbase';
import { logWorkspaceRefusal } from '@/lib/workspace-refusal';
import { isGuest } from '@/lib/guest';
import { markGuestPage } from '@/lib/guest-cleanup';
import { ownCopyOf, siteStore, takenHandles } from '@/lib/db';
import { keptSizing, lookDesign, readDesign } from '@/lib/design';
import {
  exampleFrom,
  exampleStartFrom,
  exampleArrangement,
  siteStart,
  type ExampleStart,
  type SiteStart,
} from '@/lib/example-start';
import { DEFAULT_PAGE_FRAME } from '@/lib/page-layout';
import { handleFrom, handleProblem, siteAddress } from '@/lib/handle';
import { homeDraft, readHomeStart, type HomeStart } from '@/lib/home-start';
import { inspiredLook } from '@/lib/inspired-look';
import {
  inspiredName,
  inspiredSource,
  inspiredStartFrom,
  likeFrom,
} from '@/lib/inspired';
import { isEditorBlock, isSellingBlock, savedProps } from '@/lib/blocks';
import { pageStore } from '@/lib/page-store';
import { sitePagesOn } from '@/lib/site-pages';
import {
  copyableShowcase,
  copyShowcase,
  showcaseHome,
} from '@/lib/showcase-copy';
import { quickHandles } from '@/lib/quick-copy';
import { withoutKey } from '@/lib/section-keys';
import { sellingBuilt } from '@/lib/selling/switches';
import { database, fileBucket } from '@/lib/sites';
import { type StartingLayoutId, startingLayout } from '@/lib/starter';

export interface NewSiteState {
  name: string;
  handle: string;
  layout: StartingLayoutId;
  /** From an example: a copy of it, or its look only (#582). */
  start?: ExampleStart;
  error?: string;
  /** What was refused as taken, so a quick copy (#1110) can try again. */
  taken?: 'handle' | 'name';
}

/** A page made: its workspace and site. */
interface MadeSite {
  workspaceId: string;
  siteId: string;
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
  const made = await makeSite(user, form);
  if (!('workspaceId' in made)) return made;
  // A new page asks for its look first (#18), on the editor's Design tab,
  // then goes on to its sections and the setup strip.
  redirect(`/sites/${made.workspaceId}/edit?tab=design&start=1`);
}

/**
 * The page made on levuche.com's home page: each section as the editor would
 * save it, only of the kinds this deploy offers, and its look.
 */
function madeDraft(home: HomeStart) {
  const selling = sellingBuilt(process.env);
  const hidden = withoutKey(process.env);
  return homeDraft(
    home,
    home.look
      ? { ...lookDesign(home.look), ...keptSizing(readDesign(home.theme)) }
      : readDesign(home.theme),
    (type, props) =>
      !hidden.includes(type) &&
      (isEditorBlock(type) || (selling && isSellingBlock(type)))
        ? savedProps(type, props)
        : null
  );
}

/**
 * Make a page's work, shared by the form and the quick copy (#1110). `home`
 * is the page they made on levuche.com's home page (home-start.ts).
 */
async function makeSite(
  user: { id: string; isAnonymous?: boolean | null },
  form: FormData,
  home: HomeStart | null = null
): Promise<MadeSite | NewSiteState> {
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
    workspaceId = (await bbWrites.workspace.create({ name }))._id;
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
        ...(code === 'BUSY' ? {} : { taken: 'name' as const }),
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
  const start: SiteStart =
    showcase || home ? { blocks: [] } : siteStart(name, example, layout, how);
  // Another creator's live page, read as anyone sees it; never with an example.
  const liked = example || showcase ? undefined : likeFrom(form.get('like'));
  const source = liked ? await inspiredSource(db, liked) : null;
  const store = siteStore(db, { workspaceId });
  const site = await store
    .create(handle, start.blocks)
    .catch(async (error: unknown) => {
      await bbWrites.workspace.delete(workspaceId);
      throw error;
    });
  if (!site) {
    await bbWrites.workspace.delete(workspaceId);
    return {
      ...typed,
      error: `${siteAddress(handle)} is taken. Try another.`,
      taken: 'handle',
    };
  }
  // A guest's page (#1113): freed if Buildbase removes them while idle,
  // unless they give an email or move it into an account first.
  if (isGuest(user)) await markGuestPage(db, site.id, user.id);
  const made = home && madeDraft(home);
  const from = showcase ?? (made && { siteId: site.id, draft: made });
  if (from)
    await copyShowcase(db, await fileBucket(), store, {
      source: from,
      ...(made ? { made } : {}),
      siteId: site.id,
      by: user.id,
      isSelling: isSellingBlock,
      ...(sitePagesOn(process.env)
        ? { pages: pageStore(db, { workspaceId }) }
        : {}),
    });
  // The example's look, read as the Design tab saves one.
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
  return { workspaceId, siteId: site.id };
}

/** What a quick copy answers when it can't make the page. */
export interface QuickCopyState {
  error?: string;
}

/**
 * Makes a page as a copy of a permanent showcase at once (#1110, from
 * /new?showcase=<token>&quick=1): named after the example, with a
 * generated free address (`mom-k3f9`), then opens the editor on it. A
 * second tap or a reload opens the copy this person already made from
 * that showcase instead of making another. Anything but a permanent
 * showcase goes back to the usual Make a page screen. The browser sends
 * the affiliate code it kept (`ref`, `refAt`), as the form does.
 *
 * With `made`, the page is the one they made on levuche.com's home page
 * (home-start.ts), named as they named it, at the address the home page
 * showed when they typed a name and it's free. `again` says this browser
 * already made it, so Your pages opens instead.
 */
export async function quickCopy(
  _: QuickCopyState,
  form: FormData
): Promise<QuickCopyState> {
  const user = await requireUser();
  // They came in another language (app-words): the editor keeps to it.
  const language = appLanguage(form.get('lang'));
  if (language)
    (await cookies()).set(LANGUAGE_COOKIE, language, {
      path: '/',
      maxAge: 31_536_000,
      sameSite: 'lax',
    });
  const token = form.get('showcase');
  const db = await database();
  const showcase = await copyableShowcase(db, token);
  const home = readHomeStart(form.get('made'));
  const again = form.get('again') === '1';
  if (!home || again) {
    const existing =
      showcase && (await ownCopyOf(db, user.id, showcase.siteId));
    if (existing) redirect(`/sites/${existing}/edit`);
    if (!showcase) redirect(again ? '/' : '/new');
  }

  const example = showcase && showcaseHome(showcase.draft);
  const named =
    home?.name ??
    (example && showcase
      ? inspiredName(example, showcase.handle)
      : (showcase?.handle ?? ''));
  const base = home ? handleFrom(home.address) : (showcase?.handle ?? '');
  let name = named.replace(/^@/, '').slice(0, 56) || 'My page';
  // Two rounds of a few generated addresses: the database still decides.
  for (let round = 0; round < 2; round++) {
    const handles = quickHandles(base, 5, { exact: home?.named });
    const taken = await takenHandles(db, handles);
    for (const handle of handles.filter((h) => !taken.has(h)).slice(0, 3)) {
      const attempt = new FormData();
      attempt.set('name', name);
      attempt.set('handle', handle);
      if (showcase) attempt.set('showcase', String(token));
      for (const key of ['ref', 'refAt']) {
        const value = form.get(key);
        if (typeof value === 'string') attempt.set(key, value);
      }
      const made = await makeSite(user, attempt, home);
      if ('workspaceId' in made) {
        if (showcase)
          await siteStore(db, { workspaceId: made.workspaceId }).setCopiedFrom(
            made.siteId,
            showcase.siteId,
            user.id
          );
        // `made=1`: the editor counts the new page (site_created).
        redirect(`/sites/${made.workspaceId}/edit?made=1`);
      }
      // They already have a page with that name: the copy gets a number.
      if (made.taken === 'name')
        name = `${named.replace(/^@/, '').slice(0, 54)} ${round + 2}`;
      else if (made.taken !== 'handle') return { error: made.error };
    }
  }
  return { error: 'We couldn’t make your page just now. Try again.' };
}
