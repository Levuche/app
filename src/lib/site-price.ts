/*
 * What one Levuche page costs, as levuche.page's intro says it (#284), and
 * what a year of a page's own domain costs, for its reminder emails (#590): read
 * from Buildbase's public list of add-ons, the same list the pricing page
 * reads, never typed in. A price change, a sale or another currency then
 * reaches every intro without a deploy. Plain functions, so the sites
 * Worker and the tests run them.
 */
import { formatPrice, PAGES_FEATURE, SITE_FEATURE } from './billing.ts';
import { DOMAIN_FEATURE } from './domains.ts';
import { DEFAULT_CURRENCY } from './place-currency.ts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Buildbase's public list of the org's add-ons (no sign-in): the org's id,
 * with a development environment's key after it, as the SDK sends it.
 */
export function publicAddOnsUrl(
  serverUrl: string,
  orgId: string,
  environment?: string
) {
  const subject = environment ? `${orgId}-${environment}` : orgId;
  return `${serverUrl.replace(/\/+$/, '')}/api/v1/public/${encodeURIComponent(subject)}/add-ons`;
}

/**
 * The price of the add-on that switches the `site` feature on, as people
 * read it ("$9"), from the list's answer: in the visitor's currency
 * (place-currency.ts) when it has that, else in US dollars, else its first. Null when there's no such add-on, it isn't paid
 * once, or it has no set price, so the intro names no price rather than a
 * wrong one.
 */
export function sitePriceFrom(
  answer: unknown,
  currency = DEFAULT_CURRENCY
): string | null {
  return priceOfFeature(
    answer,
    currency,
    SITE_FEATURE,
    // One page's price, never the add-on's with several (#6).
    (offer) => paidOnce(offer) && !grants(offer, PAGES_FEATURE)
  );
}

/** The price of a new site with several pages (#6), as sitePriceFrom. */
export function pagesPriceFrom(
  answer: unknown,
  currency = DEFAULT_CURRENCY
): string | null {
  return priceOfFeature(
    answer,
    currency,
    PAGES_FEATURE,
    (offer) => paidOnce(offer) && grants(offer, SITE_FEATURE)
  );
}

/** "Pay once": a lifetime add-on, or a one-time one that never runs out. */
const paidOnce = (offer: Record<string, unknown>) =>
  offer.shape === 'lifetime' ||
  (offer.shape === 'one_time' && !offer.validityDays);

const grants = (offer: Record<string, unknown>, feature: string) =>
  Array.isArray(offer.items) &&
  offer.items.some(
    (item) =>
      isRecord(item) && item.itemSlug === feature && item.itemKind === 'feature'
  );

/**
 * The price of a page's own-domain year (#590), the add-on that switches on
 * the `domain` feature for a set number of days, as people read it ("$12").
 * Null when there's none or it has no set price, so a reminder email names
 * no price rather than a wrong one.
 */
export function domainPriceFrom(
  answer: unknown,
  currency = DEFAULT_CURRENCY
): string | null {
  return priceOfFeature(
    answer,
    currency,
    DOMAIN_FEATURE,
    (offer) =>
      offer.shape === 'one_time' &&
      typeof offer.validityDays === 'number' &&
      offer.validityDays > 0
  );
}

function priceOfFeature(
  answer: unknown,
  currency: string,
  feature: string,
  shapeFits: (offer: Record<string, unknown>) => boolean
): string | null {
  if (isRecord(answer) && answer.success === false) return null;
  const body = isRecord(answer) && 'data' in answer ? answer.data : answer;
  const addOns =
    isRecord(body) && Array.isArray(body.addOns) ? body.addOns : [];
  const offer = addOns
    .filter(isRecord)
    .find((one) => grants(one, feature) && shapeFits(one));
  if (!offer) return null;
  const variants = Array.isArray(offer.pricingVariants)
    ? offer.pricingVariants.filter(isRecord)
    : [];
  const inCurrency = (code: string) =>
    variants.find((one) => String(one.currency).toLowerCase() === code);
  const variant =
    inCurrency(currency) ?? inCurrency(DEFAULT_CURRENCY) ?? variants[0];
  const amount = isRecord(variant?.prices) ? variant.prices.oneTime : undefined;
  if (
    !variant ||
    variant.customAmount ||
    typeof variant.currency !== 'string' ||
    typeof amount !== 'number' ||
    !Number.isFinite(amount) ||
    amount <= 0
  )
    return null;
  // "$9", not "$9.00", when the price is whole.
  return formatPrice({ amount, currency: variant.currency }).replace(
    /\.0+(?=\D*$)/,
    ''
  );
}

/** Where the sites Worker and /claim read Buildbase's public add-on list. */
export interface PriceConfig {
  /** The Levuche org in Buildbase, as the app's NEXT_PUBLIC_BUILDBASE_ORG_ID. */
  BUILDBASE_ORG_ID?: string;
  /** A development environment's key; unset for production. */
  BUILDBASE_ENVIRONMENT?: string;
  /** Buildbase's API; https://api.console.buildbase.app when unset. */
  BUILDBASE_SERVER_URL?: string;
}

const DEFAULT_SERVER = 'https://api.console.buildbase.app';

/**
 * What one page costs in `currency`, for levuche.page's intro (#284) and the
 * claim screen (#566), or null when the
 * org isn't set, Buildbase doesn't answer within two seconds, or the answer
 * names no price: they then say "pay once" without one. Cloudflare
 * keeps the answer for five minutes, as Buildbase does.
 */
export async function sitePrice(
  env: PriceConfig,
  fetcher: typeof fetch = fetch,
  priceFrom: (
    answer: unknown,
    currency?: string
  ) => string | null = sitePriceFrom,
  currency = DEFAULT_CURRENCY
): Promise<string | null> {
  const orgId = env.BUILDBASE_ORG_ID?.trim();
  if (!orgId) return null;
  try {
    const response = await fetcher(
      publicAddOnsUrl(
        env.BUILDBASE_SERVER_URL?.trim() || DEFAULT_SERVER,
        orgId,
        env.BUILDBASE_ENVIRONMENT?.trim() || undefined
      ),
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(2000),
        cf: { cacheTtl: 300, cacheEverything: true },
      } as RequestInit
    );
    if (!response.ok) return null;
    return priceFrom(await response.json(), currency);
  } catch {
    return null;
  }
}
