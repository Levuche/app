'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { siteIdByHandle } from '@/lib/selling/switches';
import { siteStore } from '@/lib/db';
import { siteStart } from '@/lib/example-start';
import { handleProblem } from '@/lib/handle';
import { readShowcaseFor } from '@/lib/showcase';
import { bb } from '@/lib/buildbase';
import {
  endShowcase,
  makeShowcase,
  recentClaims,
  setShowcasePermanent,
  shareShowcase,
} from '@/lib/showcase-store';
import { appUrl } from '@/lib/site';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';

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
  const siteId = found ?? (await newPageFor(handle, refuse));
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
    workspaceId = (await bb.workspace.create({ name: handle }))._id;
  } catch {
    refuse('not-made');
  }
  const store = siteStore(await database(), { workspaceId });
  const site = await store
    .create(handle, siteStart(handle).blocks)
    .catch(() => null);
  if (!site) {
    // Taken after all (a paused or deleted page keeps its address).
    await bb.workspace.delete(workspaceId).catch(() => undefined);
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
 * Makes a showcase permanent, or not (owner, 9 Dec 2026): a permanent one
 * never ends, its links never end, nobody can claim or remove it from a
 * link, and anyone can start a page as a copy of it.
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
 * A new share link for a showcase. The token is shown once, to whoever
 * pressed Share, and never put in an address, so it isn't kept in a log.
 */
export async function share(_previous: Shared | null, form: FormData) {
  const user = await requireStaff();
  const siteId = String(form.get('siteId') ?? '');
  if (!confirmed(form, await handleOf(siteId)))
    return {
      error: 'No link made: type the page’s address exactly to confirm.',
    } satisfies Shared;
  const made = await shareShowcase(await database(), siteId, user.id);
  if (!made)
    return {
      error:
        'No link made: this page is no longer a showcase, has ended or is paused. Reload to see.',
    } satisfies Shared;
  return {
    link: `${appUrl}/showcase/${made.token}`,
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
    await bb.workspace.delete(claim.fromWorkspaceId);
  } catch (error) {
    console.error('Could not delete a claimed showcase’s old workspace', error);
    done('not-owner');
  }
  done('emptied');
}
