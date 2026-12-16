'use client';

import { useCheckoutCompleted } from '@buildbase/sdk/tracking';

/** The `?done=` outcomes a paid checkout comes back with (buy-actions.ts). */
const PAID = new Set(['paid', 'pack-paid', 'badge-paid']);

/**
 * The browser's `purchase` event for a checkout BuyForm started, on the
 * page Stripe sends the creator back to after paying. It carries the same
 * event id as the Stripe session, so the ad networks count the browser's
 * event and the one Buildbase's server sends as one sale. The SDK sends it
 * only once Buildbase says the payment went through, and only once per
 * checkout, so a reload doesn't count it twice. Draws nothing.
 */
export function CheckoutReturn({ done }: { done: string | undefined }) {
  return done && PAID.has(done) ? <Completed /> : null;
}

function Completed() {
  useCheckoutCompleted();
  return null;
}
