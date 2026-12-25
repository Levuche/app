'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { siteIdByHandle } from '@/lib/selling/switches';
import { siteStore } from '@/lib/db';
import { siteStart } from '@/lib/example-start';
import { handleProblem } from '@/lib/handle';
import {
  doNotContactFor,
  leadOfSite,
  leadShareLink,
  makeLeadShowcase,
  tooManyLinks,
} from '@/lib/lead-pages';
import {
  parseShowcaseKey,
  readShowcaseFor,
  showcaseLinkPath,
} from '@/lib/showcase';
import { bb, bbWrites } from '@/lib/buildbase';
import { mayMakeShowcase } from '@/lib/showcase-access';
import { logWorkspaceRefusal } from '@/lib/workspace-refusal';
import {
  endShowcase,
  makeShowcase,
  recentClaims,
  setShowcasePermanent,
  shareShowcase,
  turnOffShowcaseLinks,
} from '@/lib/showcase-store';
import { appUrl } from '@/lib/site';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import { isStaffAdmin } from '@/lib/staff';
import { restoreShowcase } from '@/lib/showcase-takedowns';

// The Levuche team's showcase pages (#565). Each action checks the
// signed-in person is on the team again, whatever the screen showed.

function done(result: string): never {
  revalidatePath('/staff/showcases');
  redirect(`/staff/showcases?done=${result}`);
}

/**
 * Whether the page's address (its handle) was typed in the confirm sheet
 * (confirm-action.tsx, owner, 9 Dec 2026). Checked here too, so a form
 * sent without the sheet changes nothing.
 */
function confirmed(form: FormData, handle: string | null | undefined) {
  const typed = String(form.get('confirm') ?? '')
    .trim()
    .toLowerCase();
  return Boolean(handle) && typed === handle;
}

/** What the signed-in team member may do in a page's workspace. */
const permissionsIn = (workspaceId: string) =>
  bb.workspace.permissions(workspaceId);

/** The page's handle, to check the typed one against. */
async function handleOf(siteId: string): Promise<string | null> {
  const row = await (
    await database()
  )
    .prepare(
      "SELECT handle FROM handles WHERE site_id = ?1 AND kind = 'site' LIMIT 1"
    )
    .bind(siteId)
    .first<{ handle: string }>();
  return row?.handle ?? null;
}

/** Refused unless the page's address was typed to confirm. */
async function requireConfirmed(form: FormData) {
  const siteId = String(form.get('siteId') ?? '');
  if (!confirmed(form, await handleOf(siteId))) done('not-confirmed');
  return siteId;
}

/** Makes a page that has never been published a showcase for an account. */
export async function make(form: FormData) {
  const user = await requireStaff();
  const handle = String(form.get('handle') ?? '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
  const typed = String(form.get('account') ?? '').trim();
  // A refusal keeps what was typed and opens the form on it, with the
  // reason beside the fields (9 Dec 2026: "nothing happens" when the page
  // didn't exist yet).
  function refuse(result: string): never {
    revalidatePath('/staff/showcases');
    const kept = new URLSearchParams({ done: result, handle, account: typed });
    redirect(`/staff/showcases?${kept}#make`);
  }
  const account = readShowcaseFor(form.get('account'));
  if (!account) refuse('no-account');
  if (!confirmed(form, handle)) refuse('not-confirmed');
  const db = await database();
  const found = await siteIdByHandle(db, handle);
  // Never for a lead marked do not contact, by its page or its account
  // (leads, phase 2, B9).
  if (await doNotContactFor(db, { siteId: found, account }))
    refuse('do-not-contact');
  // Being on the team is no way into a creator's page.
  if (found && !(await mayMakeShowcase(db, found, permissionsIn)))
    refuse('not-member');
  const siteId = found ?? (await newPageFor(handle, refuse));
  // A page linked to a lead goes in the lead's history too.
  const lead = found ? await leadOfSite(db, found) : null;
  if (lead) {
    const made = await makeLeadShowcase(db, lead.id, account, {
      userId: user.id,
      via: 'person',
    });
    if (!made.ok)
      refuse(
        made.kind === 'not-made'
          ? made.why
          : made.kind === 'other-lead'
            ? 'other-lead'
            : made.kind === 'locked'
              ? 'do-not-contact'
              : 'not-changed'
      );
    done('made');
  }
  const result = await makeShowcase(db, { siteId, account, by: user.id });
  if (result !== 'made') refuse(result);
  done(found ? 'made' : 'made-new');
}

/**
 * A new page at the address, in the team member's own account, with the
 * usual starting sections, when there's no page there yet (owner, 9 Dec
 * 2026: making a showcase shouldn't need a trip to Make a page first).
 * Its name is the address; the team renames it in the editor.
 */
async function newPageFor(
  handle: string,
  refuse: (result: string) => never
): Promise<string> {
  if (handleProblem(handle)) refuse('bad-handle');
  let workspaceId: string;
  try {
    workspaceId = (await bbWrites.workspace.create({ name: handle }))._id;
  } catch (error) {
    logWorkspaceRefusal('showcase', error);
    refuse('not-made');
  }
  const store = siteStore(await database(), { workspaceId });
  const site = await store
    .create(handle, siteStart(handle).blocks)
    .catch(() => null);
  if (!site) {
    // Taken after all (a paused or deleted page keeps its address).
    await bbWrites.workspace.delete(workspaceId).catch(() => undefined);
    refuse('no-page');
  }
  return site.id;
}

/** Turns a showcase back into an ordinary page; its links stop at once. */
export async function end(form: FormData) {
  await requireStaff();
  const siteId = await requireConfirmed(form);
  const ended = await endShowcase(await database(), siteId);
  done(ended ? 'ended' : 'not-changed');
}

/**
 * Turns off a showcase's share links with no new one (owner, 10 Dec 2026:
 * links don't end, so this is how the team stops one). The page stays a
 * showcase; Share makes a new link when it's wanted again.
 */
export async function turnOffLinks(form: FormData) {
  await requireStaff();
  const siteId = await requireConfirmed(form);
  const off = await turnOffShowcaseLinks(await database(), siteId);
  done(off > 0 ? 'links-off' : 'not-changed');
}

/**
 * Makes a showcase permanent, or not (owner, 9 Dec 2026): nobody can claim
 * or remove a permanent one from its link, and anyone can start a page as a
 * copy of it. Making it ordinary turns its links off.
 */
export async function permanent(form: FormData) {
  await requireStaff();
  const siteId = await requireConfirmed(form);
  done(
    await setShowcasePermanent(
      await database(),
      siteId,
      form.get('permanent') === '1'
    )
  );
}

/** What pressing Share answers, shown once on the screen. */
export type Shared =
  | { link: string; endsAt: string; permanent: boolean; error?: undefined }
  | { error: string; link?: undefined };

/**
 * A new share link for a showcase. The token is never put in an address,
 * so it isn't kept in a log; the table shows the kept one to copy again.
 */
export async function share(_previous: Shared | null, form: FormData) {
  const user = await requireStaff();
  const siteId = String(form.get('siteId') ?? '');
  if (!confirmed(form, await handleOf(siteId)))
    return {
      error: 'No link made: type the page’s address exactly to confirm.',
    } satisfies Shared;
  const db = await database();
  const showcase = await db
    .prepare('SELECT showcase_for AS key FROM sites WHERE id = ?1')
    .bind(siteId)
    .first<{ key: string | null }>();
  if (
    await doNotContactFor(db, {
      siteId,
      account: parseShowcaseKey(showcase?.key ?? null),
    })
  )
    return {
      error: 'No link made: this creator is a lead marked Do not contact.',
    } satisfies Shared;
  // A lead's page: the link goes in its history, with its limit (C8).
  const lead = await leadOfSite(db, siteId);
  let made: Awaited<ReturnType<typeof shareShowcase>> = null;
  if (lead) {
    const result = await leadShareLink(
      db,
      lead.id,
      { userId: user.id, via: 'person' },
      { fresh: true }
    );
    if (!result.ok && result.kind === 'too-many-links')
      return {
        error: 'No link made: too many links made lately. Wait a few minutes.',
      } satisfies Shared;
    made = result.ok ? result.link : null;
  } else if (await tooManyLinks(db, user.id))
    return {
      error: 'No link made: too many links made lately. Wait a few minutes.',
    } satisfies Shared;
  else made = await shareShowcase(db, siteId, user.id);
  if (!made)
    return {
      error:
        'No link made: this page is no longer a showcase, was removed or is paused. Reload to see.',
    } satisfies Shared;
  return {
    link: `${appUrl}${showcaseLinkPath(made.token, made.handle)}`,
    endsAt: made.endsAt,
    permanent: made.permanent,
  } satisfies Shared;
}

/**
 * After a claim moved a page out (#567), the team's workspace it was made
 * in stands empty: its owner on the team deletes it here. Refused unless
 * that claim moved the page, and by Buildbase unless they own it.
 */
export async function deleteEmptyWorkspace(form: FormData) {
  await requireStaff();
  const id = String(form.get('claimId') ?? '');
  const claim = (await recentClaims(await database(), 200)).find(
    (one) => one.id === id && one.status === 'claimed'
  );
  if (!claim) done('not-changed');
  if (!confirmed(form, claim.handle)) done('not-confirmed');
  try {
    await bbWrites.workspace.delete(claim.fromWorkspaceId);
  } catch (error) {
    console.error('Could not delete a claimed showcase’s old workspace', error);
    done('not-owner');
  }
  done('emptied');
}

/** What Restore or Override answers, shown once on the screen. */
export type Restore =
  | { link: string; endsAt: string; error?: undefined }
  | { error: string; link?: undefined };

const RESTORE_REFUSED: Record<string, string> = {
  'not-confirmed':
    'Nothing changed: type the page’s address exactly to confirm.',
  'not-removed': 'Nothing changed: it isn’t removed now. Reload to see.',
  'not-team':
    'Not restored: someone who wasn’t signed in as the Levuche team removed it, and it may have been the creator. Only a Levuche admin can override that, with a written reason.',
  'reason-needed': 'Write why, so the log says.',
  'not-admin': 'Only a Levuche admin can override a creator’s removal.',
  'not-now':
    'Not restored: the page is paused, deleted or claimed. Reload to see.',
};

/**
 * Brings back a showcase a team member removed from its share link (owner,
 * 9 Dec 2026): a showcase again, not permanent, with a new share link
 * shown once. Refused for a removal anyone else made: that's `override`.
 */
export async function restore(_previous: Restore | null, form: FormData) {
  return restoreOrOverride(form, false);
}

/**
 * Overrides a removal made by someone who wasn't a signed-in team member,
 * who may have been the creator: a Levuche admin only (isStaffAdmin), with
 * a written reason, kept in the log.
 */
export async function override(_previous: Restore | null, form: FormData) {
  return restoreOrOverride(form, true);
}

async function restoreOrOverride(
  form: FormData,
  overriding: boolean
): Promise<Restore> {
  const user = await requireStaff();
  if (overriding && !isStaffAdmin(user))
    return { error: RESTORE_REFUSED['not-admin'] };
  const siteId = String(form.get('siteId') ?? '');
  if (!confirmed(form, await handleOf(siteId)))
    return { error: RESTORE_REFUSED['not-confirmed'] };
  const done = await restoreShowcase(await database(), {
    siteId,
    by: user.id,
    reason: String(form.get('reason') ?? ''),
    override: overriding,
  });
  if (done.result !== 'restored')
    return {
      error: RESTORE_REFUSED[done.result] ?? RESTORE_REFUSED['not-now'],
    };
  // No refresh here: the row would change and drop the link before it's
  // copied. The screen says to reload.
  return {
    link: `${appUrl}${showcaseLinkPath(done.token, done.handle)}`,
    endsAt: done.endsAt,
  };
}
