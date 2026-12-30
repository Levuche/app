import { getCloudflareContext } from '@opennextjs/cloudflare';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { bb } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { addOnsPricedIn, currencyOf } from '@/lib/place-currency';

/**
 * Stands in for the visitor's country, on the test site and in the tests
 * only: a two-letter code such as "IN". Production never reads it.
 */
export const TEST_COUNTRY_COOKIE = 'lv-test-country';

/**
 * The currency of the place this request comes from, asked once per request
 * (place-currency.ts). Dollars where Cloudflare can't tell, and on a local
 * run without it.
 */
export const currencyHere = cache(async (): Promise<string> => {
  if (buildbase.environment) {
    const asked = (await cookies()).get(TEST_COUNTRY_COOKIE)?.value;
    if (asked) return currencyOf(asked);
  }
  try {
    const { cf } = await getCloudflareContext({ async: true });
    return currencyOf((cf as { country?: unknown } | undefined)?.country);
  } catch {
    return currencyOf(null);
  }
});

/**
 * Buildbase's add-ons for the person on this request, priced in their
 * place's currency. Every screen and every buy lists them through this, so
 * what a button says is what the checkout asks.
 */
export const addOnsHere = addOnsPricedIn(bb.addOns, currencyHere);
