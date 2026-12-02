'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  closeReports,
  isReportReason,
  pauseSite,
  unpauseSite,
} from '@/lib/moderation';
import {
  pauseReason,
  pauseSeller,
  pauseSellerConfig,
} from '@/lib/selling/pause-seller';
import {
  setKillSwitch,
  setSellingAllowed,
  siteIdByHandle,
  siteSeller,
} from '@/lib/selling/switches';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';

// The Levuche team's actions on a site (#33). Each one checks the signed-in
// user is staff again, whatever the page showed, and is logged.

const note = (form: FormData) => String(form.get('note') ?? '').trim() || null;
const siteId = (form: FormData) => String(form.get('siteId') ?? '');

function done(result: string): never {
  revalidatePath('/staff');
  redirect(`/staff?done=${result}`);
}

/**
 * Pauses the site and, when it sells, its seller in Buildbase (#186), so
 * it can't take orders anywhere. The seller is paused whenever the site is
 * paused now, so pressing again after Buildbase failed tries again.
 */
export async function pause(form: FormData) {
  const user = await requireStaff();
  const reason = form.get('reason');
  if (!isReportReason(reason)) done('no-reason');
  const db = await database();
  const id = siteId(form);
  const paused = await pauseSite(db, {
    siteId: id,
    reason,
    note: note(form),
    actor: user.id,
  });
  const site = await siteSeller(db, id);
  if (site?.status === 'paused' && site.sellerRef) {
    const seller = await pauseSeller(
      pauseSellerConfig(),
      site.sellerRef,
      pauseReason(id)
    );
    if (seller === 'failed' || seller === 'off') done('seller-not-paused');
  }
  done(paused ? 'paused' : 'not-changed');
}

export async function unpause(form: FormData) {
  const user = await requireStaff();
  const unpaused = await unpauseSite(await database(), {
    siteId: siteId(form),
    note: note(form),
    actor: user.id,
  });
  done(unpaused ? 'unpaused' : 'not-changed');
}

export async function close(form: FormData) {
  const user = await requireStaff();
  const closed = await closeReports(await database(), {
    siteId: siteId(form),
    note: note(form),
    actor: user.id,
  });
  done(closed ? 'closed' : 'not-changed');
}

/** The kill switch (#186): every page stops or starts taking orders. */
export async function setSelling(form: FormData) {
  const user = await requireStaff();
  const on = form.get('on') === '1';
  await setKillSwitch(await database(), on, user.id);
  done(on ? 'selling-on' : 'selling-off');
}

/** Puts a page in the selling pilot, or takes it out (#186). */
export async function allowSelling(form: FormData) {
  const user = await requireStaff();
  const db = await database();
  const handle = String(form.get('handle') ?? '');
  const id = handle ? await siteIdByHandle(db, handle) : siteId(form);
  if (!id) done('no-page');
  const allowed = form.get('allowed') === '1';
  const changed = await setSellingAllowed(db, id, allowed, user.id);
  done(changed ? (allowed ? 'allowed' : 'disallowed') : 'no-page');
}
