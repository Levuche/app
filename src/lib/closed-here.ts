import { getCloudflareContext } from '@opennextjs/cloudflare';
import { buyerPlaceOf, closedPlace } from './selling/buyer-countries.ts';

/**
 * Whether this request comes from a place where Levuche sells nothing, its
 * own page fee and extras included (closedPlace in
 * selling/buyer-countries.ts: US sanctions, and the places the owner left
 * out). Asked before every checkout for the page fee, an extra or a domain.
 * Stripe refuses cards from most of these places too; this says so before
 * anyone types one. A place Cloudflare can't tell, or a local run without
 * one, isn't closed.
 */
export async function closedHere(): Promise<boolean> {
  try {
    const { cf } = await getCloudflareContext({ async: true });
    return closedPlace(buyerPlaceOf(cf));
  } catch {
    return false;
  }
}
