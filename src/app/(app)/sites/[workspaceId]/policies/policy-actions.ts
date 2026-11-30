'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/buildbase';
import {
  checkPolicyFields,
  isPolicyKind,
  POLICY_SUGGESTIONS,
  policyNote,
  type PolicyFieldErrors,
  slugFrom,
  STARTING_TEXT,
} from '@/lib/policies';
import { siteStore } from '@/lib/db';
import { canRepublish, policyStore } from '@/lib/policy-store';
import { database, getSite, SITE_EDIT } from '@/lib/sites';

/*
 * A creator's own policies (#10). Each action checks with Buildbase, on
 * every call, that the signed-in creator may change this site (SITE_EDIT:
 * admins and editors), whatever the page showed. Nothing here reaches
 * visitors: a published version goes on the page with a page publish.
 */

const READ_ONLY = 'You can look at this page, but not change it.';

async function editable(form: FormData) {
  const workspaceId = String(form.get('workspaceId') ?? '');
  const [{ site, can, paid }, user] = await Promise.all([
    getSite(workspaceId),
    requireUser(),
  ]);
  return {
    workspaceId,
    site,
    user,
    allowed: can(SITE_EDIT),
    // "Put it on my live page now" makes a new page version, so the page
    // has to be live (or taken down, ready to go back) and bought.
    onLivePage: paid && canRepublish(site),
    store: policyStore(await database(), { workspaceId }),
  };
}

/**
 * "Put it on my live page now" (#10): a new page version that is the live
 * one with only this policy changed, at its newest published version, or
 * taken off with keep false. Answers the outcome for ?done=.
 */
async function republish(
  workspaceId: string,
  siteId: string,
  userId: string,
  policyId: string,
  keep: boolean
) {
  const policy = await policyStore(await database(), { workspaceId }).get(
    siteId,
    policyId
  );
  const newest = policy?.history[0];
  if (!policy || (keep && !newest)) return 'not-on-page';
  const title = newest?.title ?? policy.draft?.title ?? 'Policy';
  const number = await siteStore(await database(), {
    workspaceId,
  }).republish(
    siteId,
    userId,
    keep ? `${title}, version ${newest?.number}` : `${title} taken off`,
    { policyId, keep }
  );
  return number ? (keep ? 'on-page-now' : 'off-page-now') : 'not-on-page';
}

const policyPath = (workspaceId: string, policyId: string) =>
  `/sites/${workspaceId}/policies/${policyId}`;

/** Back to the policy, saying what happened, with fresh data. */
function back(workspaceId: string, policyId: string, done: string): never {
  revalidatePath(`/sites/${workspaceId}`, 'layout');
  redirect(`${policyPath(workspaceId, policyId)}?done=${done}`);
}

export interface NewPolicyState {
  failed?: string;
  /** What was typed for Something else, kept when it's sent back. */
  title?: string;
}

/**
 * A new policy: one of the suggested kinds with its usual title and
 * address, or Something else with the title typed. It starts as a draft
 * with headings and hints, and opens in the editor.
 */
export async function createPolicy(
  _: NewPolicyState,
  form: FormData
): Promise<NewPolicyState> {
  const { workspaceId, site, allowed, store } = await editable(form);
  const kind = form.get('kind');
  const typed = String(form.get('title') ?? '');
  if (!allowed) return { failed: READ_ONLY };
  if (!isPolicyKind(kind)) return { failed: 'Pick a kind of policy.' };
  const suggestion = kind === 'other' ? null : POLICY_SUGGESTIONS[kind];
  const title = suggestion?.title ?? typed;
  const taken = await store.takenSlugs(site.id);
  // A free address from the title: shipping, then shipping-2…
  const base = suggestion?.slug ?? (slugFrom(title) || 'policy');
  let slug = base;
  for (let n = 2; taken.has(slug) && n < 100; n++)
    slug = `${base.slice(0, 36)}-${n}`;
  const checked = checkPolicyFields(
    {
      title,
      description: suggestion?.description ?? '',
      slug,
      body: STARTING_TEXT[kind],
    },
    taken
  );
  if (checked.errors)
    return {
      title: typed,
      failed:
        checked.errors.title ?? checked.errors.slug ?? 'That didn’t work.',
    };
  const made = await store.create(site.id, kind, checked.fields);
  if (made === 'full')
    return {
      title: typed,
      failed: 'This page has as many policies as it can. Remove one first.',
    };
  if (made === 'kind')
    return {
      title: typed,
      failed: `This page already has a ${suggestion?.title ?? 'policy like this'}. Open it from the list.`,
    };
  if (!made)
    return {
      title: typed,
      failed: 'That didn’t work. Reload the page and try again.',
    };
  back(workspaceId, made.id, 'created');
}

export interface PolicyState {
  errors?: PolicyFieldErrors;
  /** What happened, for the status line. */
  said?: string;
  /** Why nothing was saved. */
  failed?: string;
}

/**
 * Saves the policy's draft as it's typed, and with intent=publish then
 * publishes it as its next version, with the note given.
 */
export async function savePolicy(
  _: PolicyState,
  form: FormData
): Promise<PolicyState> {
  const { workspaceId, site, user, allowed, onLivePage, store } =
    await editable(form);
  const policyId = String(form.get('policyId') ?? '');
  const intent = form.get('intent');
  if (!allowed) return { failed: READ_ONLY };
  const taken = await store.takenSlugs(site.id, policyId);
  const checked = checkPolicyFields(Object.fromEntries(form), taken);
  if (checked.errors)
    return {
      errors: checked.errors,
      failed: 'Not saved yet. Fix what’s marked below.',
    };
  if (!(await store.saveDraft(site.id, policyId, checked.fields)))
    return { failed: 'That didn’t save. Reload the page and try again.' };
  if (intent !== 'publish' && intent !== 'publish-now')
    return { said: 'Saved' };
  const number = await store.publish(site.id, policyId, {
    note: policyNote(form.get('note')),
    by: user.id,
  });
  if (!number)
    return { failed: 'That didn’t publish. Reload the page and try again.' };
  if (intent === 'publish-now' && onLivePage)
    back(
      workspaceId,
      policyId,
      await republish(workspaceId, site.id, user.id, policyId, true)
    );
  back(workspaceId, policyId, 'published');
}

/**
 * "Put it on my live page now" for a policy's newest published version,
 * or "Take it off my live page now" with keep=false: a new page version
 * with only this policy changed. Unfinished page edits never go out.
 */
export async function putOnLivePage(form: FormData) {
  const { workspaceId, site, user, allowed, onLivePage } = await editable(form);
  const policyId = String(form.get('policyId') ?? '');
  if (!allowed) back(workspaceId, policyId, 'read-only');
  if (!onLivePage) back(workspaceId, policyId, 'not-on-page');
  back(
    workspaceId,
    policyId,
    await republish(
      workspaceId,
      site.id,
      user.id,
      policyId,
      form.get('keep') !== 'false'
    )
  );
}

/** "Start a new version": a draft copied from the newest published one. */
export async function startPolicyVersion(form: FormData) {
  const { workspaceId, site, allowed, store } = await editable(form);
  const policyId = String(form.get('policyId') ?? '');
  if (allowed) await store.startDraft(site.id, policyId);
  back(workspaceId, policyId, allowed ? 'started' : 'read-only');
}

/** Throws the draft away, back to the newest published version. */
export async function discardPolicyDraft(form: FormData) {
  const { workspaceId, site, allowed, store } = await editable(form);
  const policyId = String(form.get('policyId') ?? '');
  const done = allowed && (await store.discardDraft(site.id, policyId));
  back(workspaceId, policyId, done ? 'discarded' : 'read-only');
}

/**
 * Removes the policy, unless the live page shows it: then it stays until
 * a publish takes it off the page.
 */
export async function removePolicy(form: FormData) {
  const { workspaceId, site, allowed, store } = await editable(form);
  const policyId = String(form.get('policyId') ?? '');
  if (!allowed) back(workspaceId, policyId, 'read-only');
  const removed = await store.remove(site.id, policyId);
  if (removed === 'live') back(workspaceId, policyId, 'on-page');
  revalidatePath(`/sites/${workspaceId}`, 'layout');
  redirect(
    `/sites/${workspaceId}/settings?open=policies${removed ? '&done=policy-removed' : ''}#policies`
  );
}
