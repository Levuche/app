'use server';

import { revalidatePath } from 'next/cache';
import { GRID_SCREENS } from '@levuche/ui';
import { redirect } from 'next/navigation';
import { mustBuyFor, PAGES_FEATURE } from '@/lib/billing';
import { currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { MAX_BLOCKS, RESTORE_DAYS, siteStore } from '@/lib/db';
import {
  exampleArrangement,
  exampleCopy,
  exampleCopyTheme,
  exampleFrame,
  exampleFrom,
  exampleLook,
  isExampleApply,
  type ExampleApply,
} from '@/lib/example-start';
import { appeal } from '@/lib/moderation';
import { isPictureAddress } from '@/lib/pictures';
import { NOT_THE_TAG, searchConsoleCode } from '@/lib/search-console';
import {
  barColorHex,
  cleanShareText,
  MAX_SHARE_DESCRIPTION,
  MAX_SHARE_TITLE,
} from '@/lib/sharing';
import {
  fromFirst,
  fromForm,
  guardWith,
  refusedAsMessage,
  refusedByThrowing,
} from '@/lib/site-action';
import { database, getSite, siteAction } from '@/lib/sites';
import { mayHideBadge } from '@/lib/badge';
import { PART } from '@/lib/draft-saves';
import { savePart } from '@/lib/saved-part';
import { aBoolean, seenIn, textFields } from '@/lib/seen';
import {
  askStopUnsold,
  type DeleteStop,
  deleteStop,
  soldPagesStay,
} from '@/lib/selling/sold';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { tellTeamLater } from '@/lib/tell-team';

/** A deleted page's guard: getSite answers for it only when asked to. */
const deletedSiteAction = guardWith((workspaceId) =>
  getSite(workspaceId, true)
);

/**
 * Takes the site at /sites/<workspace id> offline, or puts it back live.
 * Only the owner and admins can (SITE_MANAGE), checked here with Buildbase
 * on every call,
 * whatever the page showed. Visitors see an "offline" page meanwhile
 * (served by the levuche.page Worker, #23).
 */
export const setSiteOffline = siteAction(
  'manage',
  { workspace: fromForm, refused: refusedByThrowing },
  async ({ site, userId, paid, pagesOwned }, form: FormData): Promise<void> => {
    const workspaceId = site.workspaceId;
    const offline = form.get('offline') === 'true';
    const store = siteStore(await database(), { workspaceId });
    // Back online is going live again, which a site has to be bought for
    // (#19), with as many pages as the version that comes back has (#6).
    if (!offline) {
      const need = mustBuyFor(
        { paid, pagesOwned },
        await store.livePageCount(site.id)
      );
      if (need)
        redirect(
          `/sites/${workspaceId}/publish?done=${need === PAGES_FEATURE ? 'online-needs-pages' : 'needs-buying'}`
        );
    }
    if (await store.setOffline(site.id, offline))
      await tellTeamLater({
        workspaceId,
        by: userId,
        notice: { kind: offline ? 'offline' : 'online' },
      });
    revalidatePath(`/sites/${workspaceId}`, 'layout');
  }
);

const DELETE_WORDS = CREATOR_SELLING_WORDS.deletePage;

/** Why the page wasn't deleted; a page that was leaves the screen. */
export type DeleteSiteResult = {
  ok: false;
  message: string;
  why?: DeleteStop;
  /** What was typed, kept in the box for another try. */
  typed?: string;
} | null;

/**
 * Deletes the site at /sites/<workspace id> (#26) once its admin has typed
 * its handle to confirm. Visitors see at once that it was removed; it can
 * be brought back as it was for RESTORE_DAYS, then it's removed for good.
 * A page that sold stays, and says why (selling/sold.ts).
 * Only the site's owner can, checked here with Buildbase on every call.
 */
export const deleteSite = siteAction(
  'delete',
  { workspace: fromForm, refused: refusedAsMessage },
  async (
    { site, userId },
    _previous: DeleteSiteResult,
    form: FormData
  ): Promise<DeleteSiteResult> => {
    const workspaceId = site.workspaceId;
    const typed = String(form.get('confirm') ?? '')
      .trim()
      .toLowerCase();
    if (typed !== site.handle)
      return { ok: false, message: 'Type the page’s address to delete it.' };
    const db = await database();
    const store = siteStore(db, { workspaceId });
    let why = await deleteStop(db, site, async (id) =>
      askStopUnsold(id, {
        serverUrl: buildbase.serverUrl,
        sessionId: await currentSessionId(),
      })
    );
    // An order that came since the page was read keeps it as well.
    if (!why) {
      const unlessSold = soldPagesStay();
      const gone = await store.deleteSite(site.id, { unlessSold });
      if (!gone && unlessSold && (await store.current())?.firstOrderAt)
        why = 'just-sold';
      if (gone)
        await tellTeamLater({
          workspaceId,
          by: userId,
          notice: { kind: 'deleted', days: RESTORE_DAYS },
        });
    }
    if (why === 'busy')
      return { ok: false, why, message: DELETE_WORDS.busy, typed };
    if (why)
      return {
        ok: false,
        why,
        message: why === 'sold' ? DELETE_WORDS.sold : DELETE_WORDS.justSold,
      };
    revalidatePath('/', 'layout');
    redirect(`/sites/${workspaceId}`);
  }
);

/**
 * Brings a deleted site back as it was (#26), within RESTORE_DAYS of
 * deleting it. Only the site's owner can, checked with Buildbase.
 */
export const restoreSite = deletedSiteAction(
  'delete',
  { workspace: fromForm, refused: refusedByThrowing },
  // The form only names the page, which the guard reads from it.
  async ({ site, userId }): Promise<void> => {
    const workspaceId = site.workspaceId;
    const store = siteStore(await database(), { workspaceId });
    if (await store.restoreSite(site.id))
      await tellTeamLater({
        workspaceId,
        by: userId,
        notice: { kind: 'restored' },
      });
    revalidatePath('/', 'layout');
    redirect(`/sites/${workspaceId}`);
  }
);

/**
 * Asks the Levuche team to look again at a paused site (#33), once per
 * pause. Admins and editors can, checked with Buildbase on every call.
 */
export const askToLookAgain = siteAction(
  'edit',
  { workspace: fromForm, refused: refusedByThrowing },
  async ({ site }, form: FormData): Promise<void> => {
    const workspaceId = site.workspaceId;
    const user = await requireUser();
    await appeal(await database(), {
      workspaceId,
      siteId: site.id,
      note: String(form.get('note') ?? ''),
      actor: user.id,
    });
    revalidatePath(`/sites/${workspaceId}`);
  }
);

/**
 * What a sharing setting's save did, for the line under its button, and
 * once saved what it saved, as the form's next `seen` (#437).
 */
export type SharingResult<Seen = unknown> = {
  ok: boolean;
  message: string;
  seen?: Seen;
  /** What was typed, kept in the boxes when it wasn't saved. */
  typed?: Record<string, string>;
} | null;

/** When a save can't tell what the screen showed, or the page is gone. */
const SAVE_AGAIN = 'That didn’t save. Reload and try again.';

/** The sharing words and look, as the Sharing form sends what it saw. */
const readSharingSeen = textFields([
  'title',
  'description',
  'picture',
  'barColor',
  'icon',
] as const);
export type SharingSeen = NonNullable<ReturnType<typeof readSharingSeen>>;

/**
 * Saves the home page's title and description for search and sharing (#7),
 * and the site's own sharing picture, browser bar colour and icon (C17).
 * All are part of the draft, so visitors see them once the site is
 * published. Admins and editors can, checked with Buildbase on every call.
 */
export const saveSharing = siteAction(
  'edit',
  { workspace: fromForm, refused: refusedAsMessage },
  async (
    access,
    _previous: SharingResult<SharingSeen>,
    form: FormData
  ): Promise<SharingResult<SharingSeen>> => {
    const { site } = access;
    const workspaceId = site.workspaceId;
    // Empty takes each away; anything else must be a picture on https or
    // uploaded here, and a colour as #rrggbb.
    const typed = (name: string) => String(form.get(name) ?? '').trim();
    const picture = typed('sharePicture');
    const icon = typed('siteIcon');
    const barColor = typed('barColor');
    if (
      (picture && !isPictureAddress(picture)) ||
      (icon && !isPictureAddress(icon))
    )
      return {
        ok: false,
        message:
          'Use a picture you upload, or one at an address starting https://.',
      };
    if (barColor && !barColorHex(barColor))
      return {
        ok: false,
        message:
          'Write the bar colour as a code like #f6f0e6, or leave it empty.',
      };
    const seen = seenIn(form, readSharingSeen);
    const store = siteStore(await database(), { workspaceId });
    const home = (await store.pages(site.id)).find((page) => page.isHome);
    if (!seen || !home) return { ok: false, message: SAVE_AGAIN };
    const words = {
      title: cleanShareText(form.get('title'), MAX_SHARE_TITLE),
      description: cleanShareText(
        form.get('description'),
        MAX_SHARE_DESCRIPTION
      ),
    };
    const look = {
      picture: picture || null,
      barColor: barColorHex(barColor),
      icon: icon || null,
    };
    // Each half saves only over what the screen showed, so a teammate's
    // newer words or look are never overwritten (#437).
    for (const write of [
      () => store.setPageSharing(home.id, words, seen),
      () => store.setSharingLook(site.id, look, seen),
    ]) {
      const saved = await savePart(access, PART.sharing(), write);
      if (!saved.ok)
        return {
          ok: false,
          message: saved.changed ?? SAVE_AGAIN,
          typed: { title: typed('title'), description: typed('description') },
        };
    }
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    return {
      ok: true,
      message: 'Saved. Visitors see it once you publish.',
      seen: { ...words, ...look },
    };
  }
);

/**
 * Shows or hides the floating "Get your own page" badge (#8), and with it
 * the footer's "Made with Levuche" (#659), on the live page, at once (no publish). Admins and editors can, checked with
 * Buildbase on every call; hiding it also needs the page to hold the
 * yearly no-badge add-on, read from Buildbase's answer for this request
 * (fail closed). Only over the setting the screen showed (#437).
 */
export const saveShowBadge = siteAction(
  'edit',
  { workspace: fromForm, refused: refusedAsMessage },
  async (
    access,
    _previous: SharingResult<boolean>,
    form: FormData
  ): Promise<SharingResult<boolean>> => {
    const { site, noBadge } = access;
    const workspaceId = site.workspaceId;
    const on = form.get('showBadge') === 'on';
    const seen = seenIn(form, aBoolean);
    if (seen === undefined) return { ok: false, message: SAVE_AGAIN };
    if (!mayHideBadge(on, noBadge))
      return {
        ok: false,
        message:
          noBadge === null
            ? 'That can’t be checked right now. Reload the page and try again.'
            : 'Hiding the badge needs the extra for this page. Buy it under Footer first.',
      };
    const saved = await savePart(access, PART.badge(), async () =>
      siteStore(await database(), { workspaceId }).setShowBadge(
        site.id,
        on,
        seen
      )
    );
    if (!saved.ok) return { ok: false, message: saved.changed ?? SAVE_AGAIN };
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    return {
      ok: true,
      message: on
        ? 'Saved. Your page shows the badge and “Made with Levuche” again.'
        : 'Saved. Your page no longer shows the badge or “Made with Levuche”.',
      seen: on,
    };
  }
);

/**
 * Turns tagging links to other sites on or off (#7), so the sites a creator
 * links to can see which visitors came from their page. Part of the draft,
 * so it reaches visitors with the next publish. Admins and editors can,
 * checked with Buildbase on every call.
 */
export const saveTagLinks = siteAction(
  'edit',
  { workspace: fromForm, refused: refusedAsMessage },
  async (
    access,
    _previous: SharingResult<boolean>,
    form: FormData
  ): Promise<SharingResult<boolean>> => {
    const { site } = access;
    const workspaceId = site.workspaceId;
    const on = form.get('tagLinks') === 'on';
    const seen = seenIn(form, aBoolean);
    if (seen === undefined) return { ok: false, message: SAVE_AGAIN };
    const saved = await savePart(access, PART.tagLinks(), async () =>
      siteStore(await database(), { workspaceId }).setTagLinks(
        site.id,
        on,
        seen
      )
    );
    if (!saved.ok) return { ok: false, message: saved.changed ?? SAVE_AGAIN };
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    return {
      ok: true,
      message: 'Saved. Visitors see it once you publish.',
      seen: on,
    };
  }
);

/**
 * Hides the site from search engines, or lets them list it again (#7). It
 * applies to the live site at once, with no publish. Admins and editors
 * can, checked with Buildbase on every call.
 */
export const setHiddenFromSearch = siteAction(
  'edit',
  { workspace: fromForm, refused: refusedAsMessage },
  async (
    { site },
    _previous: SharingResult,
    form: FormData
  ): Promise<SharingResult> => {
    const workspaceId = site.workspaceId;
    const hidden = form.get('hidden') === 'true';
    const done = await siteStore(await database(), {
      workspaceId,
    }).setHiddenFromSearch(site.id, hidden);
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    if (!done)
      return {
        ok: false,
        message: 'That didn’t change. Reload and try again.',
      };
    return {
      ok: true,
      message: hidden
        ? 'Your page now asks search engines not to list it.'
        : 'Search engines can list your page again.',
    };
  }
);

/**
 * Puts the code from Google Search Console on the live page, or takes it
 * off, so the creator can see there what people search to find it. It
 * applies at once, with no publish. For the owner and admins, checked with
 * Buildbase on every call: whoever's code it is sees the page's searches.
 */
export const saveSearchConsole = siteAction(
  'verifySearch',
  { workspace: fromForm, refused: refusedAsMessage },
  async (
    { site },
    _previous: SharingResult,
    form: FormData
  ): Promise<SharingResult> => {
    const workspaceId = site.workspaceId;
    const remove = form.get('remove') === 'true';
    const code = remove ? null : searchConsoleCode(form.get('code'));
    if (!remove && !code) return { ok: false, message: NOT_THE_TAG };
    const done = await siteStore(await database(), {
      workspaceId,
    }).setSearchConsoleCode(site.id, code);
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    if (!done)
      return {
        ok: false,
        message: 'That didn’t change. Reload and try again.',
      };
    return {
      ok: true,
      message: remove
        ? 'The code is off your page.'
        : 'Saved. Go back to Search Console and choose Verify.',
    };
  }
);

export type ApplyExampleResult =
  { how: ExampleApply; added: number } | { error: string };

/**
 * Applies one of levuche.com's examples (#580, #581) to the site's home page
 * in the draft, the way the creator picked on the overview's "Ideas for
 * your page":
 *
 * - `replace`: the home page's sections give way to the example's, with
 *   its sample words, links and pictures (exampleCopy), and the page takes
 *   its look and its one column, with no arrangement of its own, so it
 *   looks as levuche.com draws it. A page of tiles takes the usual frame,
 *   even rows and the example's arrangement on each screen instead. The page's own name stays in the header.
 * - `look`: only its look (exampleLook), over the page's own sections.
 * - `add`: its sections, filled in, at the end; the page's header stays its
 *   only one, and never past MAX_BLOCKS.
 *
 * Nothing is published. Only editors can (app:site:edit), checked here.
 */
export const applyExample = siteAction(
  'edit',
  { workspace: fromFirst, refused: (error) => ({ error }) },
  async (
    { site },
    workspaceId: string,
    ref: string,
    how: unknown
  ): Promise<ApplyExampleResult> => {
    const example = exampleFrom(ref);
    if (!example) return { error: 'That example isn’t there any more.' };
    if (!isExampleApply(how)) return { error: 'Pick how to use it.' };
    const store = siteStore(await database(), { workspaceId });
    const home = (await store.pages(site.id)).find((page) => page.isHome);
    if (!home) return { error: 'This page has no home page to change.' };
    const present = await store.blocks(home.id);
    const header = present.find((block) => block.type === 'creator-header');
    const name =
      typeof header?.props.name === 'string' && header.props.name.trim()
        ? header.props.name
        : site.name;
    let added = 0;
    if (how === 'replace') {
      const blocks = exampleCopy(example, name);
      const done = await store.replaceBlocks(home.id, blocks);
      if (!done) return { error: 'That didn’t change. Reload and try again.' };
      added = done.length;
      await store.setFrame(home.id, exampleFrame(example), home.frame);
      // A page of tiles keeps where each tile sits, on every screen.
      const arranged = exampleArrangement(example, done);
      if (arranged)
        for (const screen of GRID_SCREENS)
          await store.saveLayout(home.id, screen, arranged[screen]);
    }
    if (how === 'add') {
      const blocks = exampleCopy(example, name).filter(
        (block) => !(header && block.type === 'creator-header')
      );
      if (present.length + blocks.length > MAX_BLOCKS)
        return {
          error: `A page holds up to ${MAX_BLOCKS} sections, so these ${blocks.length} don’t fit.`,
        };
      for (const block of blocks) {
        if (!(await store.addBlock(home.id, block.type, block.props))) break;
        added++;
      }
    }
    if (how !== 'add') {
      const current = await store.theme(site.id);
      await store.setTheme(
        site.id,
        how === 'replace'
          ? exampleCopyTheme(example, current)
          : exampleLook(example, current)
      );
    }
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    return { how, added };
  }
);
