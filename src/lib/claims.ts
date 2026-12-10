import { isPaid } from '@/lib/billing';
import { bb } from '@/lib/buildbase';
import {
  claimsPaying,
  finishClaim,
  type ShowcaseClaim,
} from '@/lib/showcase-store';
import { syncLeadShowcases } from '@/lib/lead-pages';
import { database } from '@/lib/sites';

/*
 * Finishing a showcase claim (#566, #567) once Buildbase says its
 * workspace holds the page fee. Asked when the creator comes back from the
 * checkout, on the claim screen and on Your pages, so a creator who paid
 * and closed the tab still gets their page next time they sign in.
 */

/** Whether Buildbase says the claim's workspace holds the page fee. */
export async function claimPaid(claim: ShowcaseClaim) {
  try {
    return isPaid(await bb.workspace.get(claim.workspaceId));
  } catch (error) {
    console.error('Could not read a claim’s workspace', error);
    return false;
  }
}

/** Finishes one claim if it's paid; null while it isn't yet. */
export async function finishIfPaid(claim: ShowcaseClaim) {
  if (claim.status !== 'paying') return claim.status;
  if (!(await claimPaid(claim))) return null;
  const db = await database();
  const done = await finishClaim(db, claim);
  // The lead for this page shows Claimed at once (leads, phase 2, B7).
  if (done === 'claimed')
    await syncLeadShowcases(db).catch((error) =>
      console.error('Could not mark the lead claimed', error)
    );
  return done;
}

/**
 * Finishes every paid claim of the signed-in person; answers the workspace
 * of the first page that became theirs, or null.
 */
export async function finishPaidClaims(userId: string) {
  let claimed: string | null = null;
  for (const claim of await claimsPaying(await database(), userId))
    if ((await finishIfPaid(claim)) === 'claimed')
      claimed ??= claim.workspaceId;
  return claimed;
}
