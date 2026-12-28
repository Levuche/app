'use server';

import { isPreviewDays, type PreviewDays } from '@/lib/preview-link';
import { viewPath } from '@/lib/page-view';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { mustBuyFor, PAGES_FEATURE } from '@/lib/billing';
import { currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { siteStore } from '@/lib/db';
import { keptFiles, sweepFiles } from '@/lib/files';
import { policyStore } from '@/lib/policy-store';
import { agentSeenMark, draftFiles, publishProblems } from '@/lib/publish';
import { loadSellingContext, sellingSources } from '@/lib/selling';
import {
  needsSellingCheck,
  salesSeen,
  sellingRefusal,
} from '@/lib/selling/gates';
import { chosenPolicies } from '../policies/policy-pins';
import { savePageHref } from '@/lib/guest';
import { fromForm, refusedByThrowing } from '@/lib/site-action';
import { database, fileBucket, siteAction, type SiteAccess } from '@/lib/sites';
import { keepOutsidePictures, withKeptPictures } from '@/lib/kept-pictures';
import { tellTeamLater } from '@/lib/tell-team';
import { videoCovers } from '@/lib/video-covers';

/*
 * Publishing (#21): each action goes through siteAction('publish'), which
 * checks with Buildbase, on every call, that the signed-in creator may
 * publish this site (SITE_PUBLISH: the owner, admins and editors),
 * whatever the page showed, and nothing goes live on a site that
 * hasn't been bought (#19), checked with Buildbase the same way. Nothing
 * needs clearing after a publish or rollback: the levuche.page Worker caches
 * each page under its version number (sites/src/serve.ts), so the next
 * visit reads the new version.
 */

/** What every publish action works with, once the guard has let it in. */
async function publishing(
  { site, paid, pagesOwned, memberNames }: SiteAccess,
  form: FormData
) {
  const workspaceId = String(form.get('workspaceId'));
  return {
    workspaceId,
    site,
    paid,
    pagesOwned,
    user: await requireUser(),
    members: new Set(memberNames.keys()),
    store: siteStore(await database(), { workspaceId }),
  };
}

/** Each publish action goes through the one guard (#436). */
const PUBLISH = {
  workspace: fromForm,
  refused: refusedByThrowing,
  // A guest gives an email first (#1276): to the page's own email step.
  emailFirst: (_words: string, form: FormData): never =>
    redirect(savePageHref(fromForm(form))),
};

/**
 * Back to where the action was taken, saying what it did: Publish, or the
 * row of Settings that holds earlier versions and the private link.
 */
function done(
  workspaceId: string,
  outcome: string,
  from: 'publish' | 'versions' | { view: number } = 'publish'
): never {
  revalidatePath(`/sites/${workspaceId}`, 'layout');
  redirect(
    from === 'publish'
      ? `/sites/${workspaceId}/publish?done=${outcome}`
      : from === 'versions'
        ? `/sites/${workspaceId}/settings?open=versions&done=${outcome}#versions`
        : // Back on the Preview screen, at the version it was pressed on.
          `${viewPath(workspaceId, from.view)}&done=${outcome}`
  );
}

/**
 * Discard changes (#1061) is a change to the draft, so it takes what
 * editing takes (SITE_EDIT: the owner, admins and editors), checked by the
 * same guard.
 */
const EDIT = { workspace: fromForm, refused: refusedByThrowing };

/**
 * Puts the whole draft back to the live version, when it's still the draft
 * the screen showed (`seen`). The draft as it was is kept until the draft
 * changes again, for putChangesBack.
 */
export const discardChanges = siteAction(
  'edit',
  EDIT,
  async ({ site, userId }, form: FormData) => {
    const workspaceId = String(form.get('workspaceId'));
    const store = siteStore(await database(), { workspaceId });
    const result = await store.discardDraft(
      site.id,
      userId,
      String(form.get('seen') ?? '') || undefined
    );
    done(
      workspaceId,
      result.ok
        ? 'discarded'
        : result.reason === 'changed'
          ? 'discard-changed'
          : result.reason === 'busy'
            ? 'discard-busy'
            : 'discard-nothing'
    );
  }
);

/**
 * Discard on one line of What changed (#1062): puts back only the change
 * named by `key`, when the draft is still the one the screen showed
 * (`seen`). The rest of the draft stays as it is, and the draft as it was
 * is kept for putChangesBack, like any discard. A key that names no
 * change discards nothing.
 */
export const discardChange = siteAction(
  'edit',
  EDIT,
  async ({ site, userId }, form: FormData) => {
    const workspaceId = String(form.get('workspaceId'));
    const key = String(form.get('key') ?? '').slice(0, 200);
    const store = siteStore(await database(), { workspaceId });
    const result = await store.discardDraft(
      site.id,
      userId,
      String(form.get('seen') ?? '') || undefined,
      [key]
    );
    done(
      workspaceId,
      result.ok
        ? result.left.length
          ? 'discarded-part'
          : 'discarded'
        : result.reason === 'changed'
          ? 'discard-changed'
          : result.reason === 'busy'
            ? 'discard-busy'
            : 'discard-part-nothing'
    );
  }
);

/** Puts the last discarded draft back, while nothing has changed since. */
export const putChangesBack = siteAction(
  'edit',
  EDIT,
  async ({ site, userId }, form: FormData) => {
    const workspaceId = String(form.get('workspaceId'));
    const store = siteStore(await database(), { workspaceId });
    const result = await store.putBackDraft(site.id, userId);
    done(workspaceId, result.ok ? 'put-back' : 'not-put-back');
  }
);

/**
 * Publishes the draft as the next version, when it passes every check:
 * the draft's own, then the selling checks (#192) for a page that sells or
 * has pack sections. A page of free sections publishes as before: the
 * selling checks read nothing and ask Buildbase nothing for it.
 */
export const publishSite = siteAction(
  'publish',
  PUBLISH,
  async (access, form: FormData) => {
    const { workspaceId, site, paid, pagesOwned, user, members, store } =
      await publishing(access, form);
    const db = await database();
    const draft = await store.draft(site.id);
    // The same list as the Publish sheet (sellingGates): any line, or no
    // answer from Buildbase, and nothing goes out.
    const selling =
      draft && needsSellingCheck(draft)
        ? await loadSellingContext({
            db,
            workspaceId,
            site,
            draft,
            legal: draft.legal,
            policies: await policyStore(db, { workspaceId }).list(site.id),
            paid,
            members,
            env: process.env,
            sources: sellingSources({
              serverUrl: buildbase.serverUrl,
              sessionId: await currentSessionId(),
            }),
          })
        : null;
    // A showcase (#565) is never public before it's claimed.
    if (site.showcaseFor) done(workspaceId, 'showcase');
    const refused = selling ? sellingRefusal(selling.check) : null;
    if (refused) done(workspaceId, refused);
    const need = mustBuyFor({ paid, pagesOwned }, draft?.pages.length ?? 1);
    if (need)
      done(
        workspaceId,
        need === PAGES_FEATURE ? 'needs-pages' : 'needs-buying'
      );
    // The creator approves what AI agents changed (docs/AGENTS.md): if one
    // changed the draft after the list was shown, or discarded part of it
    // (#1083), nothing goes out. The editor's own sheet sends no list, so
    // any agent change, and an agent's discard that still stands, stops it.
    // Read with which of the draft's pictures are still kept, for the check
    // after it.
    const [agentChanges, discarded, kept] = await Promise.all([
      store.agentChanges(site.id, site.livePublishedAt),
      store.discarded(site.id),
      draft ? keptFiles(db, site.id, draftFiles(draft)) : null,
    ]);
    if (
      String(form.get('agentSeen') ?? '') !==
      agentSeenMark(agentChanges.at(-1)?.changedAt, discarded)
    )
      done(workspaceId, 'agent-changed');
    if (!draft || publishProblems(draft, kept ?? undefined).length > 0)
      redirect(`/sites/${workspaceId}/publish`);
    // What goes on sale is what the creator was shown: the Put on sale
    // presses listed when the sheet opened, pinned to the new version.
    const check = selling?.check ?? { state: 'free' as const };
    if (
      check.state !== 'free' &&
      String(form.get('sellingSeen') ?? '') !== salesSeen(check)
    )
      done(workspaceId, 'selling-changed');
    const note =
      String(form.get('note') ?? '')
        .trim()
        .slice(0, 200) || null;
    // YouTube's covers, copied so the live page loads nothing from Google.
    const covers = await videoCovers(db, await fileBucket(), {
      siteId: site.id,
      by: user.id,
      snapshot: draft,
    });
    // Pictures from other sites, copied so the live page loads them from
    // here; one that can't be copied is left out, and the outcome says so.
    const pictures = await keepOutsidePictures(db, await fileBucket(), {
      siteId: site.id,
      by: user.id,
      snapshot: draft,
    });
    const number = await store.publish(
      site.id,
      user.id,
      note,
      chosenPolicies(form),
      check.state === 'checked'
        ? check.sales.map((sale) => sale.confirmationId)
        : [],
      covers,
      (snapshot) => withKeptPictures(snapshot, pictures.kept)
    );
    // Pictures the new version and the draft no longer use can go (#24),
    // once the creator has their answer.
    if (number) {
      const bucket = await fileBucket();
      after(() => sweepFiles(db, bucket, site.id));
      await tellTeamLater({
        workspaceId,
        by: user.id,
        notice: { kind: 'published', note },
      });
    }
    done(
      workspaceId,
      !number
        ? 'not-published'
        : pictures.missed > 0
          ? `published-left-out-${number}`
          : `published-${number}`
    );
  }
);

/**
 * Makes another version the live one; the draft stays as it is. The version
 * goes through the same checks a publish does first: a showcase never goes
 * live, and a version with pack or selling sections only when the selling
 * checks (#192) pass for it now, with no answer from Buildbase counting as
 * a no.
 */
export const rollbackSite = siteAction(
  'publish',
  PUBLISH,
  async (access, form: FormData) => {
    const { workspaceId, site, paid, pagesOwned, user, members, store } =
      await publishing(access, form);
    if (site.showcaseFor) done(workspaceId, 'showcase', 'versions');
    if (!paid) done(workspaceId, 'needs-buying');
    const number = Number(form.get('number'));
    // Pressed on the Preview screen (page-view.ts), the answer shows there.
    const from =
      form.get('from') === 'view' && Number.isInteger(number) && number > 0
        ? { view: number }
        : 'versions';
    const version = Number.isInteger(number)
      ? await store.versionSnapshot(site.id, number)
      : null;
    if (!version) done(workspaceId, 'not-changed', from);
    if (mustBuyFor({ paid, pagesOwned }, version.pages.length))
      done(workspaceId, 'needs-pages');
    if (needsSellingCheck(version)) {
      const db = await database();
      const { check } = await loadSellingContext({
        db,
        workspaceId,
        site,
        draft: version,
        legal: version.legal,
        policies: await policyStore(db, { workspaceId }).list(site.id),
        paid,
        members,
        env: process.env,
        sources: sellingSources({
          serverUrl: buildbase.serverUrl,
          sessionId: await currentSessionId(),
        }),
      });
      if (check.state === 'cant-check')
        done(workspaceId, 'rollback-cant-check', from);
      if (sellingRefusal(check)) done(workspaceId, 'rollback-held', from);
    }
    const changed = await store.rollback(site.id, number);
    if (changed)
      await tellTeamLater({
        workspaceId,
        by: user.id,
        notice: { kind: 'version-live', number },
      });
    done(workspaceId, changed ? `live-${number}` : 'not-changed', from);
  }
);

/**
 * Makes a new preview link for a day or a week (the one before ends), or
 * ends the link now, an old /draft link with it.
 */
export const setPreviewLink = siteAction(
  'publish',
  // A guest previews their page (#1276): the link shows a draft, privately.
  { ...PUBLISH, guest: 'may' },
  async (access, form: FormData) => {
    const { workspaceId, site, store, user } = await publishing(access, form);
    if (form.get('do') === 'end') {
      await store.endPreviewLink(site.id);
      done(workspaceId, 'preview-off', 'versions');
    }
    // A showcase (#565) is seen only at its share links, with its banner.
    if (site.showcaseFor) done(workspaceId, 'showcase', 'versions');
    const days = form.get('days');
    await store.makePreviewLink(site.id, {
      days: isPreviewDays(days) ? (Number(days) as PreviewDays) : 1,
      by: user.id,
    });
    done(workspaceId, 'preview-on', 'versions');
  }
);
