'use client';

import { useTracking } from '@buildbase/sdk/tracking';
import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

/**
 * The submit button that opens the checkout for a page. The checkout is started on the server (buyAddOn), where the Buildbase SDK can't see it, so
 * this reports `checkout_opened` itself: the step between "page created" and
 * "paid" in the staff funnel (docs/FUNNEL.md). Like every analytics event it
 * reaches only the tags the visitor's cookie choice allows, and carries no
 * name, email or page address.
 * It can't be pressed again while the checkout opens, so a double press
 * doesn't start two checkouts for one page.
 */
export function BuyButton({
  className,
  value,
  currency,
  children,
}: {
  className: string;
  /** The price in major units (9, not 900). */
  value: number;
  currency: string;
  children: ReactNode;
}) {
  const { track } = useTracking();
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={`${className} disabled:cursor-wait`}
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={() =>
        track('checkout_opened', {
          value,
          currency: currency.toUpperCase(),
        })
      }
    >
      {pending ? 'Opening checkout…' : children}
    </button>
  );
}
