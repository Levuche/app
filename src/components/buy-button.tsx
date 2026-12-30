'use client';

import { useTracking } from '@buildbase/sdk/tracking';
import { useSay } from '@/components/app-words';
import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { priceValue, shownPrice } from '@/lib/billing';

/**
 * The submit button that opens the checkout for a page, inside BuyForm. The
 * SDK reports the checkout to the ad networks; this reports `checkout_opened`: the step between "page created" and
 * "paid" in the staff funnel (docs/FUNNEL.md). Like every analytics event it
 * reaches only the tags the visitor's cookie choice allows, and carries no
 * name, email or page address.
 * The price goes with the press, so the server opens the checkout only for
 * what the button said (buy-actions.ts).
 * It can't be pressed again while the checkout opens, so a double press
 * doesn't start two checkouts for one page.
 */
export function BuyButton({
  className,
  price,
  children,
}: {
  className: string;
  /** The price the button names, in the currency's smallest unit. */
  price: { amount: number; currency: string };
  children: ReactNode;
}) {
  const { track } = useTracking();
  const { pending } = useFormStatus();
  const say = useSay();
  return (
    <>
      <input type="hidden" name="shown" value={shownPrice(price)} />
      <button
        type="submit"
        className={`${className} disabled:cursor-wait`}
        disabled={pending}
        aria-busy={pending || undefined}
        onClick={() =>
          track('checkout_opened', {
            // In major units, as analytics wants it (9, not 900).
            value: priceValue(price),
            currency: price.currency.toUpperCase(),
          })
        }
      >
        {pending ? say('Opening checkout…') : children}
      </button>
    </>
  );
}
