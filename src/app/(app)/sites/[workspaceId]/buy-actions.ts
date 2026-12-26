'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  checkoutRefusal,
  NO_BADGE_FEATURE,
  NOT_SOLD_HERE,
  PAGES_FEATURE,
  refusalTag,
  SITE_FEATURE,
} from '@/lib/billing';
import { badgePath } from '@/lib/badge';
import { DOMAIN_FEATURE } from '@/lib/domains';
import { bbWrites } from '@/lib/buildbase';
import { closedHere } from '@/lib/closed-here';
import { fromForm } from '@/lib/site-action';
import {
  isAddOnFeature,
  ownsPack,
  packOfFeature,
  packsPath,
} from '@/lib/packs';
import { savePageHref } from '@/lib/guest';
import { EMAIL_NEEDED } from '@/lib/guest-upgrade';
import { appUrl } from '@/lib/site';
import { addOnFor, type SiteAccess, siteAction } from '@/lib/sites';

/*
 * Buying for a page (#19, #196, #8): the page itself (`site`, which lets it
 * go live), several pages on its site (`pages`, #6), a section pack (`pack-<name>`) or hiding the badge (`no-badge`,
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
  // A guest adds an email first (#1111), on Publish whatever they buy.
  if (outcome === EMAIL_NEEDED) return savePageHref(workspaceId);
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
 * What a buy may go ahead with: the add-on to buy, or the outcome that
 * says why not (owned already, not known, not for sale…). The same checks
 * for both ways a checkout starts: buyAddOn on the server and prepareBuy
 * for the browser.
 */
async function checkBuy(
  access: SiteAccess,
  workspaceId: string,
  slug: string
): Promise<{ offer: AddOn } | { outcome: string }> {
  if (!isAddOnFeature(slug)) return { outcome: '' };
  // Levuche sells nothing in the closed places (buyer-countries.ts).
  if (await closedHere()) return { outcome: NOT_SOLD_HERE };
  const { paid, pagesOwned, paidKnown, packs, noBadge } = access;
  const pack = packOfFeature(slug);
  if (pack) {
    // Fail closed: what the page owns must be known before selling it more.
    if (!packs.known) return { outcome: 'unknown' };
    if (ownsPack(packs, pack)) return { outcome: 'owned' };
  } else if (slug === DOMAIN_FEATURE) {
    // A domain is for a page that can go live (#590). Renewing early is
    // fine: Buildbase starts the next year when this one ends, and its
    // cap (two held) refuses a third.
    if (!paid) return { outcome: 'page-not-bought' };
  } else if (slug === SITE_FEATURE) {
    // Never sold twice: bought already, or not known (fail closed, as packs).
    if (paid) return { outcome: 'already-paid' };
    if (!paidKnown) return { outcome: 'unknown' };
  } else if (slug === PAGES_FEATURE) {
    if (pagesOwned) return { outcome: 'already-paid' };
    if (!paidKnown) return { outcome: 'unknown' };
  } else if (slug === NO_BADGE_FEATURE) {
    // Fail closed while what the page holds is unknown. Holding a year is
    // fine: the next starts when it ends, and Buildbase's cap (two held)
    // refuses a third, as for domains.
    if (noBadge === null) return { outcome: 'unknown' };
  }
  const offer = await addOnFor(workspaceId, slug, { paid });
  if (!offer?.purchasable) return { outcome: 'not-for-sale' };
  return { offer };
}

type AddOn = NonNullable<Awaited<ReturnType<typeof addOnFor>>>;

/** What Buildbase is asked for, from the server or from the browser. */
function purchaseOf(workspaceId: string, slug: string, offer: AddOn) {
  return {
    offerSlug: offer.slug,
    currency: offer.price?.currency,
    successUrl: fromCheckout(workspaceId, slug, 'paid'),
    cancelUrl: fromCheckout(workspaceId, slug, 'not-paid'),
    metadata: { workspaceId, feature: slug },
  };
}

/**
 * Opens Buildbase's checkout for the add-on that switches `slug` on (bound
 * by the form that calls it: `buyAddOn.bind(null, 'pack-media')`), and
 * comes back whether the creator pays or not. `slug` comes from the
 * browser, so only the page's own feature, the four packs' and the domain
 * year's are taken. Started here, the checkout carries none of the
 * browser's tracking, so BuyForm uses it only where the Buildbase SDK isn't
 * set up (sign-in not configured); everywhere else it starts the checkout
 * in the browser after prepareBuy.
 */
export const buyAddOn = siteAction(
  'buy',
  {
    workspace: fromForm,
    refused: (_whoCan, slug: string, form: FormData): never =>
      done(fromForm(form), slug, 'not-allowed'),
    // A guest never reaches the checkout, whatever the browser sends (#1111).
    emailFirst: (_words, slug: string, form: FormData): never =>
      done(fromForm(form), slug, EMAIL_NEEDED),
    // A purchase goes back with a fixed outcome, which can't say "too
    // fast", and Stripe's checkout is in front of it anyway.
    limited: false,
  },
  async (access: SiteAccess, slug: string, form: FormData): Promise<never> => {
    // The page the guard loaded and checked.
    const workspaceId = fromForm(form);
    const checked = await checkBuy(access, workspaceId, slug);
    if ('outcome' in checked) {
      if (!checked.outcome) redirect(`/sites/${workspaceId}`);
      done(workspaceId, slug, checked.outcome);
    }
    const { offer } = checked;

    let next: string;
    let why: string | null = null;
    try {
      const answer = await bbWrites.addOns.purchase(
        workspaceId,
        purchaseOf(workspaceId, slug, offer)
      );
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

/**
 * What the browser needs to start a checkout itself (BuyForm): the request
 * for the Buildbase SDK, and where to go after. Started in the browser, the
 * SDK adds the visit's tracking (consent, the Meta and other ad ids, the
 * page, the event id) to the Stripe session, so Buildbase's server sends
 * the purchase to the ad networks as a website event, with the same id as
 * the browser's own purchase event (docs/DEPLOY.md, Meta ads). Same guard
 * and checks as buyAddOn; when they say no it answers only where to go.
 */
export type BuyPlan =
  | { to: string }
  | {
      request: ReturnType<typeof purchaseOf>;
      /** Where a checkout that needs no payment goes. */
      paidTo: string;
      /** Where a checkout that didn't open goes; `{why}` takes the tag. */
      notBoughtTo: string;
      notBoughtWhyTo: string;
    };

export const prepareBuy = siteAction(
  'buy',
  {
    workspace: fromForm,
    refused: (_whoCan, slug: string, form: FormData): BuyPlan => ({
      to: backTo(fromForm(form), slug, 'not-allowed'),
    }),
    emailFirst: (_words, slug: string, form: FormData): BuyPlan => ({
      to: backTo(fromForm(form), slug, EMAIL_NEEDED),
    }),
    limited: false,
  },
  async (
    access: SiteAccess,
    slug: string,
    form: FormData
  ): Promise<BuyPlan> => {
    const workspaceId = fromForm(form);
    const checked = await checkBuy(access, workspaceId, slug);
    if ('outcome' in checked) {
      revalidatePath(`/sites/${workspaceId}`, 'layout');
      return {
        to: checked.outcome
          ? backTo(workspaceId, slug, checked.outcome)
          : `/sites/${workspaceId}`,
      };
    }
    return {
      request: purchaseOf(workspaceId, slug, checked.offer),
      paidTo: backTo(workspaceId, slug, 'paid'),
      notBoughtTo: backTo(workspaceId, slug, 'not-bought'),
      notBoughtWhyTo: backTo(workspaceId, slug, 'not-bought&why={why}'),
    };
  }
);
