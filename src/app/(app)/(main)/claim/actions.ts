'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  checkoutRefusal,
  mustBuyFor,
  NOT_SOLD_HERE,
  refusalTag,
} from '@/lib/billing';
import { bbWrites, requireUser } from '@/lib/buildbase';
import { logWorkspaceRefusal } from '@/lib/workspace-refusal';
import { CLAIM_COOKIE } from '@/lib/claim-cookie';
import { isGuest } from '@/lib/guest';
import { claimPaid } from '@/lib/claims';
import { closedHere } from '@/lib/closed-here';
import {
  heldByOther,
  openClaim,
  renewHold,
  claimableShowcase,
  startClaim,
} from '@/lib/showcase-store';
import { appUrl } from '@/lib/site';
import { addOnFor, database } from '@/lib/sites';

/*
 * Claiming a showcase (#566). The page is in the Levuche team's workspace,
 * and Buildbase can't hand a workspace to someone else (docs/ROLES.md), so
 * the claimer gets a workspace of their own (they make it, so they own
 * it), pays the one-time page fee on it with the usual checkout, and the
 * page moves in once Buildbase says it's paid (claims.ts, /claim/done).
 * Proof that they run the account: the share link itself, which the team
 * sends only by direct message to that account (#568).
 */

function back(outcome: string): never {
  redirect(`/claim?done=${outcome}`);
}

/** A workspace of the claimer's own for the page, named for its address. */
async function ownWorkspace(handle: string): Promise<string> {
  for (const name of [
    handle,
    `${handle} page`,
    `${handle} ${Date.now() % 10000}`,
  ]) {
    try {
      return (await bbWrites.workspace.create({ name }))._id;
    } catch (error) {
      const { status, code } = error as { status?: number; code?: string };
      if (status === 402 || status === 403) {
        logWorkspaceRefusal('claim', error);
        back('too-many');
      }
      if (status === 409 && code === 'BUSY') back('busy');
      if (status !== 409) throw error;
    }
  }
  back('busy');
}

/** "Pay and claim": the checkout for the page fee on the claimer's workspace. */
export async function claimShowcase() {
  const user = await requireUser();
  // A guest gives an email first (#1276): nothing is made or paid without one.
  if (isGuest(user)) back('email-first');
  const token = (await cookies()).get(CLAIM_COOKIE)?.value ?? '';
  const db = await database();
  const found = await claimableShowcase(db, token);
  if (!found) back('ended');

  // One claimer at a time: someone else at the checkout holds the page.
  if (await heldByOther(db, found.siteId, user.id)) back('held');
  const open = await openClaim(db, found.siteId, user.id);
  if (open && !(await renewHold(db, open))) back('held');
  const claim =
    open ??
    (await startClaim(db, {
      siteId: found.siteId,
      userId: user.id,
      workspaceId: await ownWorkspace(found.handle),
      fromWorkspaceId: found.workspaceId,
    }));
  // Someone else started in the same moment.
  if (!claim) back('held');
  const done = `${appUrl}/claim/done?claim=${claim.id}`;

  // Bought already (a claim paid before, then left): finish it.
  if (await claimPaid(claim)) redirect(done);
  // Levuche sells nothing in the closed places (buyer-countries.ts).
  if (await closedHere()) back(NOT_SOLD_HERE);
  // A showcase with several pages is bought with them (#6), in one checkout.
  const feature = mustBuyFor(
    { paid: false, pagesOwned: false },
    found.draft.pages.length
  )!;
  const offer = await addOnFor(claim.workspaceId, feature);
  if (!offer?.purchasable) back('not-for-sale');

  let next = '';
  let why: string | null = null;
  try {
    const answer = await bbWrites.addOns.purchase(claim.workspaceId, {
      offerSlug: offer.slug,
      currency: offer.price?.currency,
      successUrl: done,
      cancelUrl: `${appUrl}/claim?done=not-paid`,
      metadata: {
        workspaceId: claim.workspaceId,
        feature,
        claim: claim.id,
      },
    });
    next =
      answer.kind === 'checkout'
        ? answer.url
        : answer.kind === 'payment_required'
          ? (answer.invoice.hosted_invoice_url ?? '')
          : done;
  } catch (error) {
    const refusal = checkoutRefusal(error);
    console.error(
      'Buildbase did not start the claim checkout',
      JSON.stringify({ workspaceId: claim.workspaceId, ...refusal })
    );
    why = refusalTag(refusal);
  }
  if (!/^https?:\/\//.test(next))
    back(why ? `not-bought&why=${encodeURIComponent(why)}` : 'not-bought');
  redirect(next);
}
