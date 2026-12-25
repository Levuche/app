'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  addAccount,
  createLead,
  removeAccount,
  setStatus,
  startBatch,
  updateAccount,
  updateLead,
  type AccountInput,
  type ChangeLead,
  type LeadMatch,
} from '@/lib/lead-store';
import { bb } from '@/lib/buildbase';
import {
  leadShareLink,
  leadTest,
  linkLeadSite,
  makeLeadShowcase,
  recordShowcaseTest,
  siteIdOfHandle,
  unlinkLeadSite,
} from '@/lib/lead-pages';
import { isLeadPlatform, type LeadActor } from '@/lib/leads';
import { readShowcaseFor } from '@/lib/showcase';
import { mayMakeShowcase } from '@/lib/showcase-access';
import { database } from '@/lib/sites';
import { isStaffAdmin } from '@/lib/staff';
import { requireStaff } from '@/lib/staff-session';

// The Levuche team's lead dashboard (owner's plan, 10 Dec 2026). Each
// action checks the signed-in person is on the team again, whatever the
// screen showed, and a failed save hands back what was typed.

async function teamMember(): Promise<LeadActor> {
  const user = await requireStaff();
  return {
    userId: user.id,
    via: 'person',
    admin: isStaffAdmin(user),
    name: user.name,
  };
}

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

/** What a form shows after a save that didn't go through. */
export interface LeadFormState {
  error?: string;
  /** The field the error is about. */
  field?: string;
  /** The lead that already has an account typed (A3). */
  duplicate?: LeadMatch;
  /** What was typed, put back in the form. */
  values?: Record<string, string>;
}

const LIMITED = 'Too many changes this minute. Wait a minute and save again.';
const LOCKED = 'This lead is marked Do not contact and can’t be changed.';

function failed(
  result: Exclude<ChangeLead, { ok: true }>,
  values: Record<string, string>
): LeadFormState {
  switch (result.kind) {
    case 'invalid':
      return {
        error: result.problems[0]?.problem,
        field: result.problems[0]?.field,
        values,
      };
    case 'duplicate':
      return {
        error: 'Already in the dashboard.',
        duplicate: result.matches[0],
        values,
      };
    case 'not-found':
      return {
        error: 'That lead or account is gone. Reload the page.',
        values,
      };
    case 'locked':
      return { error: LOCKED, values };
    case 'limited':
      return { error: LIMITED, values };
  }
}

/** The rows of accounts the Add lead form sends: link-0, platform-0, … */
function accountsOf(form: FormData): AccountInput[] {
  const accounts: AccountInput[] = [];
  const primary = text(form, 'primary');
  for (let i = 0; i < 12; i++) {
    const link = text(form, `link-${i}`).trim();
    if (!link) continue;
    accounts.push({
      link,
      platform: text(form, `platform-${i}`) || null,
      followers: text(form, `followers-${i}`) || null,
      source: text(form, `source-${i}`) || null,
      isPrimary: primary === String(i),
      hasLinkPage: form.get(`linkpage-${i}`) === 'on',
      canMessage: text(form, `message-${i}`) || null,
    });
  }
  return accounts;
}

export async function addLead(
  _: LeadFormState,
  form: FormData
): Promise<LeadFormState> {
  const actor = await teamMember();
  const values: Record<string, string> = {};
  for (const [key, value] of form.entries())
    if (typeof value === 'string' && !key.startsWith('$')) values[key] = value;
  const result = await createLead(
    await database(),
    {
      displayName: text(form, 'displayName'),
      niche: text(form, 'niche'),
      language: text(form, 'language'),
      country: text(form, 'country'),
      priority: text(form, 'priority'),
      notes: text(form, 'notes'),
      researchBatchId: text(form, 'batch') || null,
      accounts: accountsOf(form),
    },
    actor
  );
  if (!result.ok) {
    if (result.kind === 'no-batch')
      return {
        error: 'That research batch is gone. Pick another.',
        field: 'batch',
        values,
      };
    return failed(result, values);
  }
  revalidatePath('/staff/leads');
  redirect(
    `/staff/leads/${result.id}?done=${result.doNotContactSameName.length ? 'created-dnc-name' : 'created'}`
  );
}

const back = (id: string, done: string): never => {
  revalidatePath(`/staff/leads/${id}`);
  revalidatePath('/staff/leads');
  redirect(`/staff/leads/${encodeURIComponent(id)}?done=${done}`);
};

export async function editLead(
  _: LeadFormState,
  form: FormData
): Promise<LeadFormState> {
  const actor = await teamMember();
  const id = text(form, 'id');
  const values = Object.fromEntries(
    ['displayName', 'niche', 'language', 'country', 'priority', 'notes'].map(
      (k) => [k, text(form, k)]
    )
  );
  const result = await updateLead(await database(), id, values, actor);
  if (!result.ok) return failed(result, values);
  return back(id, result.changed ? 'edited' : 'unchanged');
}

export async function changeStatus(
  _: LeadFormState,
  form: FormData
): Promise<LeadFormState> {
  const actor = await teamMember();
  const id = text(form, 'id');
  const values = {
    status: text(form, 'status'),
    reason: text(form, 'reason'),
    lookAgainOn: text(form, 'lookAgainOn'),
  };
  const result = await setStatus(await database(), id, values, actor);
  if (!result.ok) {
    if (result.kind === 'refused')
      return { error: result.problem, field: 'status', values };
    if (result.kind === 'changed')
      return {
        error: 'Someone changed this lead just now. Reload the page.',
        values,
      };
    if (result.kind === 'limited') return { error: LIMITED, values };
    return { error: 'That lead is gone. Reload the page.', values };
  }
  return back(id, 'status');
}

export async function addLeadAccount(
  _: LeadFormState,
  form: FormData
): Promise<LeadFormState> {
  const actor = await teamMember();
  const id = text(form, 'id');
  const values = Object.fromEntries(
    ['link', 'platform', 'followers', 'source', 'message'].map((k) => [
      k,
      text(form, k),
    ])
  );
  const result = await addAccount(
    await database(),
    id,
    {
      link: values.link,
      platform: values.platform || null,
      followers: values.followers || null,
      source: values.source || null,
      isPrimary: form.get('primary') === 'on',
      hasLinkPage: form.get('linkpage') === 'on',
      canMessage: values.message || null,
    },
    actor
  );
  if (!result.ok) return failed(result, values);
  return back(id, 'account-added');
}

export async function editLeadAccount(
  _: LeadFormState,
  form: FormData
): Promise<LeadFormState> {
  const actor = await teamMember();
  const id = text(form, 'id');
  const accountId = text(form, 'accountId');
  const values = Object.fromEntries(
    ['link', 'followers', 'source', 'message'].map((k) => [k, text(form, k)])
  );
  const result = await updateAccount(
    await database(),
    id,
    accountId,
    {
      link: values.link,
      followers: values.followers || null,
      source: values.source || null,
      isPrimary: form.get('primary') === 'on',
      hasLinkPage: form.get('linkpage') === 'on',
      canMessage: values.message || 'unknown',
    },
    actor
  );
  if (!result.ok) return failed(result, values);
  return back(id, result.changed ? 'account-changed' : 'unchanged');
}

export async function removeLeadAccount(form: FormData) {
  const actor = await teamMember();
  const id = text(form, 'id');
  const result = await removeAccount(
    await database(),
    id,
    text(form, 'accountId'),
    actor
  );
  back(
    id,
    result.ok
      ? 'account-removed'
      : result.kind === 'invalid'
        ? 'last-account'
        : result.kind
  );
}

export async function newBatch(
  _: LeadFormState,
  form: FormData
): Promise<LeadFormState> {
  const actor = await teamMember();
  const brief = text(form, 'brief');
  const result = await startBatch(await database(), brief, actor);
  if (!result.ok)
    return {
      error: 'problem' in result ? result.problem : LIMITED,
      values: { brief },
    };
  revalidatePath('/staff/leads');
  redirect(`/staff/leads/new?batch=${result.id}`);
}

// Phase 2: the lead's page, its showcase and its share link. Each answers
// with a word for the lead screen (DONE there); a refusal changes nothing.

/** What the signed-in team member may do in a page's workspace. */
const permissionsIn = (workspaceId: string) =>
  bb.workspace.permissions(workspaceId);

/** Links a page to the lead, by its levuche.page address. */
export async function linkLeadPage(form: FormData) {
  const actor = await teamMember();
  const id = text(form, 'id');
  const db = await database();
  const siteId = await siteIdOfHandle(db, text(form, 'address'));
  if (!siteId) return back(id, 'no-site');
  if (!(await mayMakeShowcase(db, siteId, permissionsIn)))
    return back(id, 'not-member');
  const result = await linkLeadSite(db, id, siteId, actor);
  back(
    id,
    result.ok ? (result.changed ? 'page-linked' : 'unchanged') : result.kind
  );
}

/** Takes the page off the lead; the page stays as it is. */
export async function unlinkLeadPage(form: FormData) {
  const actor = await teamMember();
  const id = text(form, 'id');
  const result = await unlinkLeadSite(await database(), id, actor);
  back(id, result.ok ? 'page-unlinked' : result.kind);
}

/** Makes the lead's page a showcase, for the account typed or its primary. */
export async function makeLeadPageShowcase(form: FormData) {
  const actor = await teamMember();
  const id = text(form, 'id');
  const typed = text(form, 'account').trim();
  const platform = text(form, 'platform');
  const account = typed
    ? readShowcaseFor(typed, isLeadPlatform(platform) ? platform : undefined)
    : null;
  if (typed && !account) return back(id, 'no-account');
  const db = await database();
  // Asked again: the page may have been claimed since it was linked.
  const linked = (await leadTest(db, id))?.siteId;
  if (linked && !(await mayMakeShowcase(db, linked, permissionsIn)))
    return back(id, 'not-member');
  const result = await makeLeadShowcase(db, id, account, actor);
  back(
    id,
    result.ok
      ? 'showcase-made'
      : result.kind === 'not-made'
        ? result.why
        : result.kind
  );
}

/** Records the check on a phone, a tablet and a computer. */
export async function recordLeadShowcaseTest(form: FormData) {
  const actor = await teamMember();
  const id = text(form, 'id');
  const result = await recordShowcaseTest(
    await database(),
    id,
    text(form, 'notes'),
    actor
  );
  back(id, result.ok ? 'tested' : result.kind);
}

/** Makes a share link (a new one even when one works, with `fresh`). */
export async function makeLeadShareLink(form: FormData) {
  const actor = await teamMember();
  const id = text(form, 'id');
  const result = await leadShareLink(await database(), id, actor, {
    fresh: form.get('fresh') === '1',
  });
  back(
    id,
    result.ok ? (result.madeNow ? 'link-made' : 'link-kept') : result.kind
  );
}
