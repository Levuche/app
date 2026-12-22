'use client';

import { useGuestUpgrade, usePurchaseAddOn } from '@buildbase/sdk/react';
import { type ReactNode, useRef, useState } from 'react';
import { checkoutRefusal, refusalTag } from '@/lib/billing';
import { isAuthConfigured } from '@/lib/buildbase-config';
import { type BuyPlan, buyAddOn, prepareBuy } from './buy-actions';
import { GuestEmailStep } from './guest-email-step';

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
 *
 * A guest (#1111) adds an email first: the press opens GuestEmailStep in
 * place of the button, and once Buildbase takes the code the checkout goes
 * on with the same form. `askEmail` opens that step at once (Save my page).
 * prepareBuy refuses a guest on the server whatever the browser sends.
 */
export function BuyForm(props: {
  feature: string;
  workspaceId: string;
  className?: string;
  /** Open the guest's email step at once (Publish with ?save=1). */
  askEmail?: boolean;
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
  askEmail = false,
  children,
}: {
  feature: string;
  workspaceId: string;
  className?: string;
  askEmail?: boolean;
  children: ReactNode;
}) {
  const { purchaseAddOn } = usePurchaseAddOn(workspaceId);
  const upgrade = useGuestUpgrade();
  const formRef = useRef<HTMLFormElement>(null);
  const [asked, setAsked] = useState(false);
  // The email step shows for a guest who pressed Buy (or came for Save my
  // page), and stays until they go on, through its code and done steps.
  const emailStep =
    (asked || askEmail) && (upgrade.isGuest || upgrade.step !== 'details');

  // A form action of the browser's own, so the button's useFormStatus
  // shows "Opening checkout…" until the browser leaves for Stripe.
  async function buy(form: FormData) {
    if (upgrade.isGuest && upgrade.step !== 'done') {
      setAsked(true);
      return;
    }
    return checkout(form);
  }

  async function checkout(form: FormData) {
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
    <>
      {emailStep ? (
        <div data-guest-buy className="flex flex-col gap-2">
          <GuestEmailStep
            workspaceId={workspaceId}
            upgrade={upgrade}
            autoFocus
            onDone={() =>
              formRef.current
                ? checkout(new FormData(formRef.current))
                : undefined
            }
          />
        </div>
      ) : null}
      <form
        ref={formRef}
        action={buy}
        className={className}
        hidden={emailStep || undefined}
      >
        {children}
      </form>
    </>
  );
}
