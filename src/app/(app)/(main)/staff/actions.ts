'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { closeCancellation } from '@/lib/cancel-store';
import {
  closeReports,
  isReportReason,
  pauseSite,
  unpauseSite,
} from '@/lib/moderation';
import {
  findSeller,
  pauseReason,
  pauseSeller,
  pauseSellerConfig,
} from '@/lib/selling/pause-seller';
import {
  keepSellerRef,
  setKillSwitch,
  setSellingAllowed,
  siteIdByHandle,
  siteSeller,
} from '@/lib/selling/switches';
import { endTogether } from '@/lib/selling/member-notices';
import { dropStop } from '@/lib/selling/member-stops';
import { serviceMail } from '@/lib/selling/service-mail-settings';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import { sendTestAlert } from '@/lib/test-alert';

// The Levuche team's actions on a site (#33). Each one checks the signed-in
// user is staff again, whatever the page showed, and is logged.

const note = (form: FormData) => String(form.get('note') ?? '').trim() || null;
const siteId = (form: FormData) => String(form.get('siteId') ?? '');

function done(result: string): never {
  revalidatePath('/staff');
  redirect(`/staff?done=${result}`);
}

/**
 * Ends a paused page's memberships at once (#386), for a page taken down
 * for abuse. Whether all of them are; the daily job goes on with the rest.
 */
async function endMembers(
  db: Awaited<ReturnType<typeof database>>,
  siteId: string,
  workspaceId: string,
  by: string
) {
  try {
    const { left } = await endTogether(
      { DB: db, MEMBERSHIP_EXTRAS: process.env.MEMBERSHIP_EXTRAS },
      serviceMail(),
      { workspaceId, siteId, by }
    );
    return !left;
  } catch (error) {
    console.error(
      'end a page’s memberships',
      error instanceof Error ? error.name : 'unknown'
    );
    return false;
  }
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
  const ended =
    site?.status === 'paused' && form.get('endMembers') === 'yes'
      ? await endMembers(db, id, site.workspaceId, user.id)
      : null;
  if (site?.status === 'paused') {
    const config = pauseSellerConfig();
    let sellerRef = site.sellerRef;
    // Start selling finds the seller by workspace and keeps no id (#771):
    // look it up, keep it, then pause it. Only a page in the selling pilot
    // can have one, so no other pause asks Buildbase.
    if (!sellerRef && site.sellingAllowed === 1) {
      const found = await findSeller(config, site.workspaceId);
      if (found === 'failed' || found === 'off') done('seller-not-paused');
      if (typeof found === 'object') {
        sellerRef = found.id;
        await keepSellerRef(db, id, sellerRef);
      }
    }
    if (sellerRef) {
      const seller = await pauseSeller(config, sellerRef, pauseReason(id));
      if (seller === 'failed' || seller === 'off') done('seller-not-paused');
    }
  }
  if (ended !== null) done(ended ? 'paused-ended' : 'paused-ending');
  done(paused ? 'paused' : 'not-changed');
}

/** Ends the memberships of a page that's paused already (#386). */
export async function endMemberships(form: FormData) {
  const user = await requireStaff();
  const db = await database();
  const id = siteId(form);
  const site = await siteSeller(db, id);
  if (site?.status !== 'paused' || form.get('sure') !== 'yes')
    done('not-changed');
  const ended = await endMembers(db, id, site.workspaceId, user.id);
  done(ended ? 'members-ended' : 'members-ending');
}

/**
 * Unpauses the site. Its seller stays paused: Buildbase lets the app's key
 * pause a seller and never lift it, so the team is told to press Resume
 * there, or the page would come back and refuse every order.
 */
export async function unpause(form: FormData) {
  const user = await requireStaff();
  const db = await database();
  const id = siteId(form);
  const unpaused = await unpauseSite(db, {
    siteId: id,
    note: note(form),
    actor: user.id,
  });
  if (!unpaused) done('not-changed');
  // Who joins from now on isn't one of those that were ended (#386). The
  // daily job does it too, should this fail.
  await dropStop({ DB: db }, 'taken-down', id).catch(() => {});
  const site = await siteSeller(db, id);
  if (site && (site.sellerRef || site.sellingAllowed === 1)) {
    const seller = await findSeller(pauseSellerConfig(), site.workspaceId);
    if (seller === 'failed') done('unpaused-seller-unknown');
    if (typeof seller === 'object' && seller.paused)
      done('unpaused-seller-paused');
  }
  done('unpaused');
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

/**
 * Closes a cancellation that isn't paid back in Buildbase, whose own event
 * closes the others (src/lib/billing-events.ts).
 */
export async function closeCancelled(form: FormData) {
  const user = await requireStaff();
  const closed = await closeCancellation(
    await database(),
    String(form.get('id') ?? ''),
    user.id
  );
  done(closed ? 'cancel-closed' : 'not-changed');
}

/** The kill switch (#186): every page stops or starts taking orders. */
export async function setSelling(form: FormData) {
  const user = await requireStaff();
  const on = form.get('on') === '1';
  await setKillSwitch(await database(), on, user.id);
  done(on ? 'selling-on' : 'selling-off');
}

/** Turns selling off for one page, or back on (#186). */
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

/** Makes one harmless error, to see that the error alerts still arrive. */
export async function testAlert() {
  await requireStaff();
  done(sendTestAlert() ? 'alert-sent' : 'alert-failed');
}
