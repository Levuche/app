'use client';

import { useTracking } from '@buildbase/sdk/tracking';
import type { ReactNode } from 'react';

/**
 * The submit button that opens the checkout for a page. The checkout is
 * started on the server (buySite), where the Buildbase SDK can't see it, so
 * this reports `checkout_opened` itself: the step between "page created" and
 * "paid" in the staff funnel (docs/FUNNEL.md). Like every analytics event it
 * reaches only the tags the visitor's cookie choice allows, and carries no
 * name, email or page address.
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
  return (
    <button
      type="submit"
      className={className}
      onClick={() =>
        track('checkout_opened', {
          value,
          currency: currency.toUpperCase(),
        })
      }
    >
      {children}
    </button>
  );
}
