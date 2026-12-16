'use client';

import { usePurchaseAddOn } from '@buildbase/sdk/react';
import type { ReactNode } from 'react';
import { checkoutRefusal, refusalTag } from '@/lib/billing';
import { isAuthConfigured } from '@/lib/buildbase-config';
import { type BuyPlan, buyAddOn, prepareBuy } from './buy-actions';

/** Leaves the app for an address: Stripe's checkout, or a page of ours. */
const go = (to: string) => window.location.assign(to);

/**
 * The form that buys an add-on for a page (the page itself, a section
 * pack, the no-badge year or an own-domain year): `feature` is the add-on's
 * feature, and the form holds a hidden `workspaceId` and a submit button,
 * as before.
 *
 * The checkout starts in the browser, through the Buildbase SDK, so the
 * Stripe session carries the visit's tracking (consent, the ad networks'
 * browser ids, the page and the event id). Buildbase's server then sends
 * the purchase to the ad networks as a website event under the same id as
 * the browser's own purchase event (CheckoutReturn), and Meta can tie the
 * sale to an ad. The server still decides whether the page may buy
 * (prepareBuy: the same guard and checks as before). Without the SDK (sign-in
 * not set up) the form falls back to buyAddOn, which starts the checkout on
 * the server, as it did before.
 */
export function BuyForm(props: {
  feature: string;
  workspaceId: string;
  className?: string;
  children: ReactNode;
}) {
  return isAuthConfigured ? (
    <SdkBuyForm {...props} />
  ) : (
    <form
      action={buyAddOn.bind(null, props.feature)}
      className={props.className}
    >
      {props.children}
    </form>
  );
}

function SdkBuyForm({
  feature,
  workspaceId,
  className,
  children,
}: {
  feature: string;
  workspaceId: string;
  className?: string;
  children: ReactNode;
}) {
  const { purchaseAddOn } = usePurchaseAddOn(workspaceId);

  // A form action of the browser's own, so the button's useFormStatus
  // shows "Opening checkout…" until the browser leaves for Stripe.
  async function buy(form: FormData) {
    const plan: BuyPlan = await prepareBuy(feature, form);
    if ('to' in plan) return go(plan.to);
    try {
      const answer = await purchaseAddOn(plan.request, { redirect: false });
      const next =
        answer.kind === 'checkout'
          ? answer.url
          : answer.kind === 'payment_required'
            ? (answer.invoice.hosted_invoice_url ?? '')
            : plan.paidTo;
      if (answer.kind !== 'added' && !/^https?:\/\//.test(next)) {
        console.error(
          'Buildbase started the checkout with no address to open',
          JSON.stringify({ workspaceId, offer: plan.request.offerSlug })
        );
        return go(plan.notBoughtTo);
      }
      return go(next);
    } catch (error) {
      // Buildbase's own code and status, so the console says why it said no.
      const refusal = checkoutRefusal(error);
      console.error(
        'Buildbase did not start the checkout',
        JSON.stringify({
          workspaceId,
          offer: plan.request.offerSlug,
          ...refusal,
        })
      );
      const why = refusalTag(refusal);
      return go(
        why
          ? plan.notBoughtWhyTo.replace('{why}', encodeURIComponent(why))
          : plan.notBoughtTo
      );
    }
  }

  return (
    <form action={buy} className={className}>
      {children}
    </form>
  );
}
