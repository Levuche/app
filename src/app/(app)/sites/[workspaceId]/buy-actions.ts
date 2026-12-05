'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  BILLING_MANAGE,
  checkoutRefusal,
  refusalTag,
  SITE_FEATURE,
} from '@/lib/billing';
import { bb, requireUser } from '@/lib/buildbase';
import {
  isAddOnFeature,
  ownsPack,
  packOfFeature,
  packsPath,
} from '@/lib/packs';
import { appUrl } from '@/lib/site';
import { addOnFor, getSite } from '@/lib/sites';

/*
 * Buying for a page (#19, #196): the page itself (`site`, which lets it go
 * live) or a section pack (`pack-<name>`). Each is a Buildbase add-on on the
 * page's workspace, found by the feature it grants, at the price Buildbase
 * has for it. Only those who manage the page's billing (its admins,
 * `workspace:billing:manage`) can buy, checked with Buildbase on every call
 * whatever the page showed. AI agents never reach this: they can only
 * raise a `billing` request, which always waits for the creator
 * (src/lib/agent/billing-actions.ts).
 */

/**
 * Where a buy comes back to: Publish for the page, Settings > Section
 * packs for a pack, saying what happened.
 */
function backTo(workspaceId: string, feature: string, outcome: string) {
  const pack = packOfFeature(feature);
  return pack
    ? packsPath(workspaceId, outcome, pack)
    : `/sites/${workspaceId}/publish?done=${outcome}`;
}

/** Back to the app from the checkout, which is on another host. */
const fromCheckout = (workspaceId: string, feature: string, outcome: string) =>
  `${appUrl}${backTo(workspaceId, feature, outcome)}`;

function done(workspaceId: string, feature: string, outcome: string): never {
  revalidatePath(`/sites/${workspaceId}`, 'layout');
  redirect(backTo(workspaceId, feature, outcome));
}

/**
 * Opens Buildbase's checkout for the add-on that switches `slug` on (bound
 * by the form that calls it: `buyAddOn.bind(null, 'pack-media')`), and
 * comes back whether the creator pays or not. `slug` comes from the
 * browser, so only the page's own feature and the four packs' are taken.
 */
export async function buyAddOn(slug: string, form: FormData) {
  const workspaceId = String(form.get('workspaceId') ?? '');
  const [{ paid, paidKnown, packs, can }] = await Promise.all([
    getSite(workspaceId),
    requireUser(),
  ]);
  if (!isAddOnFeature(slug)) redirect(`/sites/${workspaceId}`);
  const pack = packOfFeature(slug);
  if (!can(BILLING_MANAGE)) done(workspaceId, slug, 'not-allowed');
  if (pack) {
    // Fail closed: what the page owns must be known before selling it more.
    if (!packs.known) done(workspaceId, slug, 'unknown');
    if (ownsPack(packs, pack)) done(workspaceId, slug, 'owned');
  } else if (slug === SITE_FEATURE) {
    // Never sold twice: bought already, or not known (fail closed, as packs).
    if (paid) done(workspaceId, slug, 'already-paid');
    if (!paidKnown) done(workspaceId, slug, 'unknown');
  }

  const offer = await addOnFor(workspaceId, slug);
  if (!offer?.purchasable) done(workspaceId, slug, 'not-for-sale');

  let next: string;
  let why: string | null = null;
  try {
    const answer = await bb.addOns.purchase(workspaceId, {
      offerSlug: offer.slug,
      currency: offer.price?.currency,
      successUrl: fromCheckout(workspaceId, slug, 'paid'),
      cancelUrl: fromCheckout(workspaceId, slug, 'not-paid'),
      metadata: { workspaceId, feature: slug },
    });
    next =
      answer.kind === 'checkout'
        ? answer.url
        : answer.kind === 'payment_required'
          ? (answer.invoice.hosted_invoice_url ?? '')
          : fromCheckout(workspaceId, slug, 'paid');
  } catch (error) {
    // Buildbase's own words, status and code, so the log says why it said
    // no (the error alone logged only its stack).
    const refusal = checkoutRefusal(error);
    console.error(
      'Buildbase did not start the checkout',
      JSON.stringify({ workspaceId, offer: offer.slug, ...refusal })
    );
    why = refusalTag(refusal);
    next = '';
  }
  if (!/^https?:\/\//.test(next)) {
    if (!why)
      console.error(
        'Buildbase started the checkout with no address to open',
        JSON.stringify({ workspaceId, offer: offer.slug })
      );
    done(
      workspaceId,
      slug,
      why ? `not-bought&why=${encodeURIComponent(why)}` : 'not-bought'
    );
  }
  redirect(next);
}
