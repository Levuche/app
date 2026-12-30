// Which currency Levuche's own prices (a page, several pages, a domain, no
// badge) are shown and charged in. Two parts:
//
// 1. `currencyOf`: a country's own currency, from the table below. It says
//    nothing about what's on sale.
// 2. `offersIn`: Buildbase's prices in that currency, or in US dollars when
//    any add-on has none in it. So a currency goes on sale the moment it is
//    switched on in Buildbase (Settings > General > Billing currencies) and
//    every add-on has a price in it, with no change here.
//
// A caller always names a currency, dollars included. Buildbase answers one
// that names none in the org's first currency by letter, so once rupees are
// on sale everyone would be asked for rupees.
//
// Creators' own products are not this: they keep the currency their creator
// chose. No Next.js here, so the sites Worker and the tests run it.
// levuche.com keeps the same table (Levuche/website, src/lib/currency.ts):
// change both together.
import type { IAddOnOffers, ScopedActions } from '@buildbase/sdk';

/** What everyone without a currency of their own sees and pays. */
export const DEFAULT_CURRENCY = 'usd';

/** Each currency and the countries (ISO 3166) that use it. */
const COUNTRIES: Record<string, string> = {
  aed: 'AE',
  aud: 'AU CC CX KI NF NR TV',
  brl: 'BR',
  cad: 'CA',
  chf: 'CH LI',
  czk: 'CZ',
  dkk: 'DK FO GL',
  eur: 'AD AT AX BE BG BL CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM TF VA XK YT',
  gbp: 'GB GG IM JE',
  hkd: 'HK',
  inr: 'IN',
  jpy: 'JP',
  mxn: 'MX',
  nok: 'BV NO SJ',
  nzd: 'CK NU NZ PN TK',
  pln: 'PL',
  sek: 'SE',
  sgd: 'SG',
  thb: 'TH',
  try: 'TR',
  zar: 'ZA',
};

const BY_COUNTRY = new Map(
  Object.entries(COUNTRIES).flatMap(([currency, countries]) =>
    countries.split(' ').map((country) => [country, currency] as const)
  )
);

/**
 * The currency of a country as Cloudflare names it ("IN"). Dollars for one
 * that has no line above and for a place that can't be told (none, "XX" and
 * Tor's "T1").
 */
export const currencyOf = (country: unknown): string =>
  (typeof country === 'string' &&
    BY_COUNTRY.get(country.trim().toUpperCase())) ||
  DEFAULT_CURRENCY;

/**
 * A workspace's add-ons in `currency`, or in dollars when any of them has no
 * price in it, so one screen never mixes two currencies. A page that paid
 * before keeps the currency it paid in, whatever is asked: Buildbase holds
 * it to that one, since a customer is billed in one currency.
 */
export async function offersIn(
  list: (currency: string) => Promise<IAddOnOffers>,
  currency: string
): Promise<IAddOnOffers> {
  const answer = await list(currency);
  if (
    currency === DEFAULT_CURRENCY ||
    answer.locked ||
    (answer.offers ?? []).every((offer) => offer.price)
  )
    return answer;
  return list(DEFAULT_CURRENCY);
}

type AddOns = ScopedActions['addOns'];

/**
 * Buildbase's add-on calls with every list priced in the currency `here`
 * answers. A purchase names the listed price's currency itself.
 */
export const addOnsPricedIn = (
  addOns: AddOns,
  here: () => string | Promise<string>
): AddOns => ({
  list: async (workspaceId) =>
    offersIn(
      (currency) => addOns.list(workspaceId, { currency }),
      await here()
    ),
  purchase: (workspaceId, request) => addOns.purchase(workspaceId, request),
  cancel: (workspaceId, grantId) => addOns.cancel(workspaceId, grantId),
  grants: (workspaceId) => addOns.grants(workspaceId),
});
