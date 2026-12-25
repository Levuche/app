'use server';

import { isSafeHref } from '@levuche/ui';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/buildbase';
import { fullLink } from '@/lib/full-link';
import {
  checkLegalHref,
  customLinks,
  isLegalKind,
  MAX_CUSTOM_LINKS,
  MAX_CUSTOM_TITLE,
  withLegalLink,
} from '@/lib/legal';
import {
  checkPolicyFields,
  MAX_POLICIES,
  POLICY_SUGGESTIONS,
  type PolicyKind,
  policyNote,
  type PolicyFieldErrors,
  freeSlug,
  slugFrom,
  STARTING_TEXT,
  hintsLeft,
  hintsLeftWords,
} from '@/lib/policies';
import { siteStore } from '@/lib/db';
import { canRepublish, policyStore } from '@/lib/policy-store';
import { PART } from '@/lib/draft-saves';
import { savePart } from '@/lib/saved-part';
import { fromForm, TOO_FAST } from '@/lib/site-action';
import {
  database,
  SITE_PUBLISH,
  siteAction,
  type SiteAccess,
} from '@/lib/sites';

/*
 * A creator's own policies (#10). Each action goes through
 * siteAction('edit'), which checks with Buildbase, on every call, that the
 * signed-in creator may change this site (SITE_EDIT: the owner, admins and
 * editors), whatever the page showed. Nothing here reaches
 * visitors: a published version goes on the page with a page publish.
 */

/** What every policy action works with, once the guard has let it in. */
async function editing({ site, can, paid }: SiteAccess, form: FormData) {
  const workspaceId = String(form.get('workspaceId'));
  return {
    workspaceId,
    site,
    user: await requireUser(),
    // "Put it on my live page now" makes a new page version, so the page
    // has to be live (or taken down, ready to go back) and bought.
    // It publishes, so it needs SITE_PUBLISH as well as SITE_EDIT.
    onLivePage: paid && canRepublish(site) && can(SITE_PUBLISH),
    store: policyStore(await database(), { workspaceId }),
  };
}

/** The policy a form names. */
const policyOf = (form: FormData) => String(form.get('policyId') ?? '');

/** A policy action that answers a refusal by going back to the policy. */
const BACK_TO_POLICY = {
  workspace: fromForm,
  refused: (whoCan: string, form: FormData): never =>
    back(
      fromForm(form),
      policyOf(form),
      whoCan === TOO_FAST ? 'too-fast' : 'read-only'
    ),
};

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

/**
 * Starts a written policy: one of the suggested kinds with its usual title
 * and address, or any other page with the title typed. It starts as a
 * draft with headings and hints. Answers its id, or why it couldn't.
 */
async function startPolicy(
  store: ReturnType<typeof policyStore>,
  siteId: string,
  kind: PolicyKind,
  typed: string
): Promise<{ id: string } | { failed: string }> {
  const suggestion = kind === 'other' ? null : POLICY_SUGGESTIONS[kind];
  const title = suggestion?.title ?? typed;
  const taken = await store.takenSlugs(siteId);
  // A free address from the title: shipping, then shipping-2…
  const slug = freeSlug(suggestion?.slug ?? slugFrom(title), taken);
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
      failed:
        checked.errors.title ?? checked.errors.slug ?? 'That didn’t work.',
    };
  const made = await store.create(siteId, kind, checked.fields);
  if (made === 'full') return { failed: FULL };
  if (made === 'kind')
    return {
      failed: `This page already has a ${suggestion?.title ?? 'policy like this'}. Open it from the list.`,
    };
  if (!made)
    return { failed: 'That didn’t work. Reload the page and try again.' };
  return { id: made.id };
}

const FULL = `This page has ${MAX_POLICIES} policies and pages, as many as it can. Remove one first.`;

/** What a policy's card in Settings sends back. */
export interface PolicyChoiceState {
  /** What was typed, kept when it's sent back to fix. */
  href?: string;
  title?: string;
  errors?: { href?: string; title?: string };
  /** What happened, for the status line. */
  said?: string;
  /** Why nothing changed. */
  failed?: string;
}

/** What was typed on a policy's card, kept when it's sent back. */
function typedChoice(form: FormData) {
  return {
    // "yoursite.com/privacy" is read as https://yoursite.com/privacy.
    href: fullLink(String(form.get('href') ?? '').trim()),
    title: String(form.get('title') ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
  };
}

/**
 * A policy's card in Settings (#10): for one of the four kinds (`slot` is
 * its name), a page of the creator's own linked elsewhere (`page:<id>`) or
 * a new page (`new`, with a title), or the Shipping and returns policy
 * (`shipping`, #349), which is only ever written here. `intent=link` uses the creator's own
 * page elsewhere: it saves the link into the draft, for the next publish.
 * `intent=remove` takes that link off. `intent=write` starts one written
 * in Levuche and opens it in the editor.
 */
export const policyChoice = siteAction(
  'edit',
  {
    workspace: fromForm,
    refused: (failed, _state: PolicyChoiceState, form: FormData) => ({
      ...typedChoice(form),
      failed,
    }),
  },
  async (
    access,
    _state: PolicyChoiceState,
    form: FormData
  ): Promise<PolicyChoiceState> => {
    const { workspaceId, site, store } = await editing(access, form);
    const slot = String(form.get('slot') ?? '');
    const intent = form.get('intent');
    const typed = typedChoice(form);
    const { href, title } = typed;
    const kind = isLegalKind(slot) ? slot : null;
    const pageId = slot.startsWith('page:') ? slot.slice(5) : null;
    const isNew = slot === 'new';
    const shipping = slot === 'shipping' && intent === 'write';
    if (!kind && !pageId && !isNew && !shipping)
      return { ...typed, failed: 'That didn’t work. Reload the page.' };
    if ((isNew || pageId) && intent !== 'remove') {
      const error = !title
        ? 'Give this page a title, such as Shipping and returns.'
        : title.length > MAX_CUSTOM_TITLE
          ? `Use a title of up to ${MAX_CUSTOM_TITLE} characters.`
          : null;
      if (error)
        return {
          ...typed,
          errors: { title: error },
          failed: 'Nothing changed. Fix what’s marked.',
        };
    }

    const sites = siteStore(await database(), { workspaceId });
    if (intent === 'write') {
      if (pageId)
        return { ...typed, failed: 'That didn’t work. Reload the page.' };
      const started = await startPolicy(
        store,
        site.id,
        shipping ? 'shipping' : (kind ?? 'other'),
        title
      );
      if ('failed' in started) return { ...typed, failed: started.failed };
      back(workspaceId, started.id, 'created');
    }

    if (intent === 'remove') {
      if (isNew) return {};
      const saved = await sites.changeLegal(site.id, (links) =>
        withLegalLink(links, kind ?? { id: pageId ?? '' }, null)
      );
      if (saved === false)
        return {
          ...typed,
          failed: 'That didn’t save. Reload the page and try again.',
        };
      revalidatePath(`/sites/${workspaceId}`, 'layout');
      return {
        said: 'Link removed. Your page stops showing it once you publish.',
      };
    }

    const checked = checkLegalHref(href, isSafeHref);
    if (checked.href === undefined)
      return {
        ...typed,
        errors: { href: checked.error },
        failed: 'Nothing changed. Fix what’s marked.',
      };
    if (isNew) {
      const written = await store.list(site.id);
      const linked = customLinks(await sites.legal(site.id), isSafeHref);
      if (written.length + linked.length >= MAX_POLICIES)
        return { ...typed, failed: FULL };
    }
    const saved = await sites.changeLegal(site.id, (links) =>
      withLegalLink(
        links,
        kind ?? {
          id: pageId ?? crypto.randomUUID().replace(/-/g, '').slice(0, 12),
          title,
        },
        checked.href
      )
    );
    if (saved === null)
      return {
        ...typed,
        failed: isNew
          ? `This page links to ${MAX_CUSTOM_LINKS} pages of yours, as many as it can. Remove one first.`
          : 'That link isn’t there any more. Reload the page.',
      };
    if (saved === false)
      return {
        ...typed,
        failed: 'That didn’t save. Reload the page and try again.',
      };
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    return {
      href: isNew ? '' : checked.href,
      title: isNew ? '' : title,
      said: 'Saved. Your page shows this link once you publish.',
    };
  }
);

export interface PolicyState {
  errors?: PolicyFieldErrors;
  /** What happened, for the status line. */
  said?: string;
  /** Why nothing was saved. */
  failed?: string;
  /** The draft's saved time after this save, for the next one (#437). */
  savedAt?: string;
}

/**
 * Saves the policy's draft as it's typed, and with intent=publish then
 * publishes it as its next version, with the note given.
 */
export const savePolicy = siteAction(
  'edit',
  { workspace: fromForm, refused: (failed) => ({ failed }) },
  async (access, _: PolicyState, form: FormData): Promise<PolicyState> => {
    const { workspaceId, site, user, onLivePage, store } = await editing(
      access,
      form
    );
    const policyId = String(form.get('policyId') ?? '');
    const intent = form.get('intent');
    const [taken, own] = await Promise.all([
      store.takenSlugs(site.id, policyId),
      store.ownSlugs(site.id, policyId),
    ]);
    const checked = checkPolicyFields(Object.fromEntries(form), taken, own);
    if (checked.errors)
      return {
        errors: checked.errors,
        failed: 'Not saved yet. Fix what’s marked.',
      };
    const savedAt = form.get('savedAt');
    // Named when a teammate or an agent saved it meanwhile (#437).
    const result = await savePart(access, PART.policy(policyId), () =>
      store.saveDraft(
        site.id,
        policyId,
        checked.fields,
        typeof savedAt === 'string' ? savedAt : undefined
      )
    );
    if (!result.ok)
      return {
        failed:
          result.changed ?? 'That didn’t save. Reload the page and try again.',
      };
    const saved = result.value;
    if (intent !== 'publish' && intent !== 'publish-now')
      return { said: 'Saved', savedAt: saved.updatedAt };
    // The starting hints are for the creator, never for visitors (#517).
    const left = hintsLeft(checked.fields.body);
    if (left.length)
      return {
        errors: { body: hintsLeftWords(left) },
        failed: 'Saved, not published yet. Fix what’s marked.',
        savedAt: saved.updatedAt,
      };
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
);

/**
 * "Put it on my live page now" for a policy's newest published version,
 * or "Take it off my live page now" with keep=false: a new page version
 * with only this policy changed. Unfinished page edits never go out.
 */
export const putOnLivePage = siteAction(
  'edit',
  BACK_TO_POLICY,
  async (access, form: FormData) => {
    const { workspaceId, site, user, onLivePage } = await editing(access, form);
    const policyId = String(form.get('policyId') ?? '');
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
);

/** "Start a new version": a draft copied from the newest published one. */
export const startPolicyVersion = siteAction(
  'edit',
  BACK_TO_POLICY,
  async (access, form: FormData) => {
    const { workspaceId, site, store } = await editing(access, form);
    const policyId = String(form.get('policyId') ?? '');
    await store.startDraft(site.id, policyId);
    back(workspaceId, policyId, 'started');
  }
);

/** Throws the draft away, back to the newest published version. */
export const discardPolicyDraft = siteAction(
  'edit',
  BACK_TO_POLICY,
  async (access, form: FormData) => {
    const { workspaceId, site, store } = await editing(access, form);
    const policyId = String(form.get('policyId') ?? '');
    const done = await store.discardDraft(site.id, policyId);
    back(workspaceId, policyId, done ? 'discarded' : 'not-discarded');
  }
);

/**
 * Removes the policy, unless the live page shows it: then it stays until
 * a publish takes it off the page.
 */
export const removePolicy = siteAction(
  'edit',
  BACK_TO_POLICY,
  async (access, form: FormData) => {
    const { workspaceId, site, store } = await editing(access, form);
    const policyId = String(form.get('policyId') ?? '');
    const removed = await store.remove(site.id, policyId);
    if (removed === 'live') back(workspaceId, policyId, 'on-page');
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    redirect(
      `/sites/${workspaceId}/settings?open=policies${removed ? '&done=policy-removed' : ''}#policies`
    );
  }
);
