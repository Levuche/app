/*
 * Where Levuche's pages don't sell yet, by what is sold. A page sells to
 * buyers everywhere else, whatever the product's own country list says.
 *
 * - Nothing at all, free or paid, goes to the places in NOTHING_HERE and
 *   the regions in CLOSED_REGIONS: US sanctions (Levuche is a US
 *   company's), Syria, where Stripe doesn't work, and Russia and Belarus,
 *   left out by the owner's call (2026-12-26). Levuche's own checkout for
 *   the page fee and the extras is closed there too (closedPlace).
 * - What's free (a free download, a free call) and tips go everywhere else
 *   (the owner, 2026-12-26): nothing free is a sale, and a tip that gives
 *   nothing back isn't one for VAT.
 * - Custom work (`service`) also goes to the UK, with the Isle of Man. A
 *   person makes it for one buyer, so it isn't the kind of digital sale the
 *   platform owes VAT on there. The buyer first asks for the work to start
 *   (START_CONSENT in service-buy.ts). The EU waits for its withdrawal
 *   button, and India, Brazil and Mexico for an accountant.
 * - Everything else (downloads, paid calls, goods) stays out of the EU, the
 *   UK, India, Brazil and Mexico (2026-12-10 and #1454), where tax can be
 *   owed from the first sale and the platform can be the one that owes it.
 *
 * The Isle of Man is part of the UK for VAT and Monaco is part of France,
 * but Cloudflare gives each its own code, so both are listed too (#821).
 *
 * The place is where the buyer's connection comes from, so this is the
 * first check, not the only one: a buyer on a VPN reads as elsewhere. The
 * second is Buildbase's: the `download`, `tip` and `service` item types
 * sell only to the billing countries they list, and refund a paid order
 * from outside them. Change them together: a country opened here stays
 * closed for paid things until its type lists it (docs/SITES.md, "Where
 * buyers can be"). (`call` has no list, since a type that can be free can't
 * have one, and `physical` lists where it ships.)
 *
 * Plain data with no imports, for the sites Worker and node's tests.
 */

/** The 27 countries of the European Union. */
const EU = [
  'AT',
  'BE',
  'BG',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GR',
  'HR',
  'HU',
  'IE',
  'IT',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SE',
  'SI',
  'SK',
] as const;

/**
 * Inside the EU's or the UK's VAT area with a code of their own: the Isle
 * of Man (UK) and Monaco (France).
 */
const INSIDE_VAT_AREA = ['IM', 'MC'] as const;

/**
 * Where a foreign digital seller can owe tax from the first sale: India,
 * Brazil and Mexico.
 */
const FIRST_SALE_TAX = ['IN', 'BR', 'MX'] as const;

/**
 * Nothing is sold or given here: Cuba, Iran and North Korea (US sanctions
 * on the whole country), Syria (Stripe's own list), and Russia and Belarus.
 */
const NOTHING_HERE: ReadonlySet<string> = new Set([
  'CU',
  'IR',
  'KP',
  'SY',
  'RU',
  'BY',
]);

/**
 * Regions US sanctions cover inside a country that isn't covered, by
 * Cloudflare's `regionCode` (ISO 3166-2 without the country): Crimea,
 * Sevastopol, Donetsk and Luhansk in Ukraine. The sanctions name only the
 * occupied parts of the last two, which a region can't tell apart, so the
 * whole of each is left out.
 */
const CLOSED_REGIONS: Readonly<Record<string, ReadonlySet<string>>> = {
  UA: new Set(['43', '40', '14', '09']),
};

/**
 * Where nothing that could owe tax from its first sale goes, which is
 * everything paid but tips and custom work: the EU, the UK, the Isle of Man
 * and Monaco, India, Brazil and Mexico, and the places in NOTHING_HERE.
 */
export const BLOCKED_BUYER_COUNTRIES: ReadonlySet<string> = new Set([
  ...EU,
  'GB',
  ...INSIDE_VAT_AREA,
  ...FIRST_SALE_TAX,
  ...NOTHING_HERE,
]);

/** Where custom work isn't sold: as above, with the UK open. */
const NO_CUSTOM_WORK: ReadonlySet<string> = new Set(
  [...BLOCKED_BUYER_COUNTRIES].filter(
    (country) => country !== 'GB' && country !== 'IM'
  )
);

/**
 * The countries kept out of each paid kind of product, by Buildbase's item
 * type key. A kind that isn't here is kept out of BLOCKED_BUYER_COUNTRIES.
 */
const CLOSED_TO_KIND: Readonly<Record<string, ReadonlySet<string>>> = {
  tip: NOTHING_HERE,
  service: NO_CUSTOM_WORK,
};

/** Where a connection comes from, as Cloudflare says it. */
export interface BuyerPlace {
  /** Two letters, or null when it isn't known. */
  country: string | null;
  /** The region's code inside the country, when Cloudflare gives one. */
  region: string | null;
}

/**
 * The buyer's country from Cloudflare's `cf.country`, or null when it
 * isn't known: missing, "XX" (Cloudflare couldn't tell) or "T1" (Tor).
 */
export function buyerCountryOf(country: unknown): string | null {
  if (typeof country !== 'string') return null;
  const code = country.toUpperCase();
  return /^[A-Z]{2}$/.test(code) && code !== 'XX' ? code : null;
}

/** The place in Cloudflare's `request.cf` (its `country` and `regionCode`). */
export function buyerPlaceOf(cf: unknown): BuyerPlace {
  const { country, regionCode } = (
    typeof cf === 'object' && cf !== null ? cf : {}
  ) as { country?: unknown; regionCode?: unknown };
  return {
    country: buyerCountryOf(country),
    region:
      typeof regionCode === 'string' && /^[A-Z0-9]{1,3}$/i.test(regionCode)
        ? regionCode.toUpperCase()
        : null,
  };
}

/**
 * Whether nothing at all is sold or given at this place, Levuche's own page
 * fee and extras included. A place that isn't known isn't one of these.
 */
export function closedPlace({ country, region }: BuyerPlace): boolean {
  if (country === null) return false;
  if (NOTHING_HERE.has(country)) return true;
  return (
    region !== null &&
    Object.hasOwn(CLOSED_REGIONS, country) &&
    CLOSED_REGIONS[country].has(region)
  );
}

/**
 * Whether a buyer here may have this from a Levuche page at all: `free`
 * when nothing is paid, else by its item type key. Never one whose country
 * isn't known, since that could be a closed one.
 */
export function buyerAllowed(
  place: BuyerPlace,
  { free = false, typeKey }: { free?: boolean; typeKey?: string } = {}
): boolean {
  if (place.country === null || closedPlace(place)) return false;
  if (free) return true;
  const closed =
    typeKey !== undefined && Object.hasOwn(CLOSED_TO_KIND, typeKey)
      ? CLOSED_TO_KIND[typeKey]
      : BLOCKED_BUYER_COUNTRIES;
  return !closed.has(place.country);
}

/**
 * Whether the law where this buyer is lets them cancel custom work for 14
 * days, unless they asked for it to start sooner: the UK, and the Isle of
 * Man with it. The buy page then asks (START_CONSENT in service-buy.ts).
 */
export const asksToStart = (country: string | null): boolean =>
  country === 'GB' || country === 'IM';
