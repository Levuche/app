'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/buildbase';
import { siteStore } from '@/lib/db';
import { keptFiles, sweepFiles } from '@/lib/files';
import { draftFiles, publishProblems } from '@/lib/publish';
import { chosenPolicies } from '../policies/policy-pins';
import { database, fileBucket, getSite, SITE_EDIT } from '@/lib/sites';

/*
 * Publishing (#21): each action checks with Buildbase, on every call, that
 * the signed-in creator may change this site (SITE_EDIT: admins and
 * editors), whatever the page showed, and nothing goes live on a site that
 * hasn't been bought (#19), checked with Buildbase the same way. Nothing
 * needs clearing after a publish or rollback: the levuche.page Worker caches
 * each page under its version number (sites/src/serve.ts), so the next
 * visit reads the new version.
 */

async function editable(form: FormData) {
  const workspaceId = String(form.get('workspaceId') ?? '');
  const [{ site, can, paid }, user] = await Promise.all([
    getSite(workspaceId),
    requireUser(),
  ]);
  if (!can(SITE_EDIT))
    throw new Error('You can look at this page, but not change it.');
  return {
    workspaceId,
    site,
    paid,
    user,
    store: siteStore(await database(), { workspaceId }),
  };
}

/**
 * Back to where the action was taken, saying what it did: Publish, or the
 * row of Settings that holds earlier versions and the private link.
 */
function done(
  workspaceId: string,
  outcome: string,
  from: 'publish' | 'versions' = 'publish'
): never {
  revalidatePath(`/sites/${workspaceId}`, 'layout');
  redirect(
    from === 'publish'
      ? `/sites/${workspaceId}/publish?done=${outcome}`
      : `/sites/${workspaceId}/settings?open=versions&done=${outcome}#versions`
  );
}

/** Publishes the draft as the next version, when it passes every check. */
export async function publishSite(form: FormData) {
  const { workspaceId, site, paid, user, store } = await editable(form);
  if (!paid) done(workspaceId, 'needs-buying');
  // The creator approves what AI agents changed (docs/AGENTS.md): if one
  // changed the draft after the list was shown, nothing goes out. The
  // editor's own sheet sends no list, so any agent change stops it.
  const newest = (await store.agentChanges(site.id, site.livePublishedAt)).at(
    -1
  );
  if (String(form.get('agentSeen') ?? '') !== (newest?.changedAt ?? ''))
    done(workspaceId, 'agent-changed');
  const draft = await store.draft(site.id);
  const kept = draft
    ? await keptFiles(await database(), site.id, draftFiles(draft))
    : null;
  if (!draft || publishProblems(draft, kept ?? undefined).length > 0)
    redirect(`/sites/${workspaceId}/publish`);
  const note =
    String(form.get('note') ?? '')
      .trim()
      .slice(0, 200) || null;
  const number = await store.publish(
    site.id,
    user.id,
    note,
    chosenPolicies(form)
  );
  // Pictures the new version and the draft no longer use can go (#24).
  if (number) await sweepFiles(await database(), await fileBucket(), site.id);
  done(workspaceId, number ? `published-${number}` : 'not-published');
}

/** Makes another version the live one; the draft stays as it is. */
export async function rollbackSite(form: FormData) {
  const { workspaceId, site, paid, store } = await editable(form);
  if (!paid) done(workspaceId, 'needs-buying');
  const number = Number(form.get('number'));
  const changed =
    Number.isInteger(number) && (await store.rollback(site.id, number));
  done(workspaceId, changed ? `live-${number}` : 'not-changed', 'versions');
}

/** Turns the private preview link on, with a new address, or off. */
export async function setPreviewLink(form: FormData) {
  const { workspaceId, site, store } = await editable(form);
  const on = form.get('on') === 'true';
  await store.setPreview(site.id, on);
  done(workspaceId, on ? 'preview-on' : 'preview-off', 'versions');
}
