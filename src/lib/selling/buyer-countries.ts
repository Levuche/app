/*
 * Where Levuche's pages don't sell yet: buyers in these countries can't buy
 * from any creator's page, whatever the product's own country list says.
 * The owner decided to keep EU and UK buyers out at launch (2026-12-10),
 * until Levuche is set up for VAT there. To keep another country out, add
 * its two-letter code (ISO 3166-1 alpha-2, as Cloudflare's `cf.country`
 * gives it) to BLOCKED_BUYER_COUNTRIES.
 *
 * India, Brazil and Mexico are out too (the owner, 2026-12-24, #1454): a
 * foreign digital seller can owe tax there from the first sale, Brazil's
 * from 2027-01-01. Only what's paid is kept from them: a free download or
 * a free call is no sale, so people there may still have one. Cuba, Iran
 * and North Korea are out of everything, free or paid: US sanctions cover
 * the whole country, and Levuche is a US company's.
 *
 * The Isle of Man is part of the UK for VAT and Monaco is part of France,
 * but Cloudflare gives each its own code, so both are listed too (#821).
 *
 * The country is where the buyer's connection comes from, so this is the
 * first check, not the only one: a buyer on a VPN reads as elsewhere. The
 * second is Buildbase's: the `download`, `tip` and `service` item types
 * sell only to billing countries outside this list, and refund a paid order
 * from inside it. Change them together. (`call` has no list, since a type
 * that can be free can't have one, and `physical` lists where it ships.)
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
 * Brazil and Mexico. Nothing paid is sold there; what's free still is.
 */
const NOTHING_PAID = ['IN', 'BR', 'MX'] as const;

/**
 * Whole countries under US sanctions: Cuba, Iran and North Korea. The
 * parts of Ukraine under them read as `UA` here, so this can't tell them
 * apart.
 */
const SANCTIONED = ['CU', 'IR', 'KP'] as const;

/**
 * Buyers here can't buy from any Levuche page: the EU, the UK, the Isle of
 * Man and Monaco, India, Brazil and Mexico, and Cuba, Iran and North Korea.
 */
export const BLOCKED_BUYER_COUNTRIES: ReadonlySet<string> = new Set([
  ...EU,
  'GB',
  ...INSIDE_VAT_AREA,
  ...NOTHING_PAID,
  ...SANCTIONED,
]);

/**
 * The buyer's country from Cloudflare's `cf.country`, or null when it
 * isn't known: missing, "XX" (Cloudflare couldn't tell) or "T1" (Tor).
 */
export function buyerCountryOf(country: unknown): string | null {
  if (typeof country !== 'string') return null;
  const code = country.toUpperCase();
  return /^[A-Z]{2}$/.test(code) && code !== 'XX' ? code : null;
}

/**
 * Whether a buyer may buy from a Levuche page at all: not from a blocked
 * country, and not from one that isn't known, since that could be one.
 * Something free is also given in India, Brazil and Mexico.
 */
export function buyerAllowed(
  country: string | null,
  { free = false }: { free?: boolean } = {}
): country is string {
  if (country === null) return false;
  if (free && NOTHING_PAID.some((one) => one === country)) return true;
  return !BLOCKED_BUYER_COUNTRIES.has(country);
}
