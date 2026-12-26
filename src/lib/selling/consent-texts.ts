/*
 * The exact words of each box a buyer can tick, for the hash kept with
 * their yes (buyer_consents.text_hash). The seller's name and an amount are
 * left as `{seller}` and `{later}`: the hash is then of Levuche's own
 * sentence, the same for every page, and names nobody.
 */
import { BUYER_SELLING_WORDS } from '../selling-copy.ts';
import { laterCharge } from './service-buy.ts';
import type { ServiceTerms } from './services.ts';

const SELLER = '{seller}';

/** The box for the seller's emails. */
export const newsText = () => BUYER_SELLING_WORDS.checkout.news(SELLER);

/** The box for the later charge, as this service's buy page words it. */
export function cardText(terms: ServiceTerms): string {
  const charge = laterCharge(terms, () => '{later}');
  if (!charge) throw new Error('This service charges nothing later');
  return BUYER_SELLING_WORDS.service.buy.card(SELLER, charge);
}
