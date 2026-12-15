'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  checkoutRefusal,
  NO_BADGE_FEATURE,
  refusalTag,
  SITE_FEATURE,
} from '@/lib/billing';
import { badgePath } from '@/lib/badge';
import { DOMAIN_FEATURE } from '@/lib/domains';
import { bb } from '@/lib/buildbase';
import { fromForm } from '@/lib/site-action';
import {
  isAddOnFeature,
  ownsPack,
  packOfFeature,
  packsPath,
} from '@/lib/packs';
import { appUrl } from '@/lib/site';
import { addOnFor, type SiteAccess, siteAction } from '@/lib/sites';

/*
 * Buying for a page (#19, #196, #8): the page itself (`site`, which lets it
 * go live), a section pack (`pack-<name>`) or hiding the badge (`no-badge`,
 * billed yearly). Each is a Buildbase add-on on the
 * page's workspace, found by the feature it grants, at the price Buildbase
 * has for it. Only those who manage the page's billing (its owner and
 * admins, `workspace:billing:manage`) can buy: the action goes through
 * siteAction('buy'), checked with Buildbase on every call whatever the
 * page showed (#438). AI agents never reach this: they can only
 * raise a `billing` request, which always waits for the creator
 * (src/lib/agent/billing-actions.ts).
 */

/**
 * Where a buy comes back to: Publish for the page, Settings > Section
 * packs for a pack, the Domain page for a domain year, Settings > Footer
 * for the badge, saying what happened.
 */
function backTo(workspaceId: string, feature: string, outcome: string) {
  if (feature === NO_BADGE_FEATURE) return badgePath(workspaceId, outcome);
  if (feature === DOMAIN_FEATURE)
    return `/sites/${workspaceId}/domain?done=${outcome}`;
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
 * browser, so only the page's own feature, the four packs' and the domain
 * year's are taken.
 */
export const buyAddOn = siteAction(
  'buy',
  {
    workspace: fromForm,
    refused: (_whoCan, slug: string, form: FormData): never =>
      done(fromForm(form), slug, 'not-allowed'),
    // A purchase goes back with a fixed outcome, which can't say "too
    // fast", and Stripe's checkout is in front of it anyway.
    limited: false,
  },
  async (
    { paid, paidKnown, packs, noBadge }: SiteAccess,
    slug: string,
    form: FormData
  ): Promise<never> => {
    // The page the guard loaded and checked.
    const workspaceId = fromForm(form);
    if (!isAddOnFeature(slug)) redirect(`/sites/${workspaceId}`);
    const pack = packOfFeature(slug);
    if (pack) {
      // Fail closed: what the page owns must be known before selling it more.
      if (!packs.known) done(workspaceId, slug, 'unknown');
      if (ownsPack(packs, pack)) done(workspaceId, slug, 'owned');
    } else if (slug === DOMAIN_FEATURE) {
      // A domain is for a page that can go live (#590). Renewing early is
      // fine: Buildbase starts the next year when this one ends, and its
      // cap (two held) refuses a third.
      if (!paid) done(workspaceId, slug, 'page-not-bought');
    } else if (slug === SITE_FEATURE) {
      // Never sold twice: bought already, or not known (fail closed, as packs).
      if (paid) done(workspaceId, slug, 'already-paid');
      if (!paidKnown) done(workspaceId, slug, 'unknown');
    } else if (slug === NO_BADGE_FEATURE) {
      // Fail closed while what the page holds is unknown. Holding a year is
      // fine: the next starts when it ends, and Buildbase's cap (two held)
      // refuses a third, as for domains.
      if (noBadge === null) done(workspaceId, slug, 'unknown');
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
);
