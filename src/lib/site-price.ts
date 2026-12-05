/*
 * What one Levuche page costs, as levuche.page's intro says it (#284): read
 * from Buildbase's public list of add-ons, the same list the pricing page
 * reads, never typed in. A price change, a sale or another currency then
 * reaches every intro without a deploy. Plain functions, so the sites
 * Worker and the tests run them.
 */
import { formatPrice, SITE_FEATURE } from './billing.ts';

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
 * read it ("$9"), from the list's answer: in US dollars when it has them,
 * else its first currency. Null when there's no such add-on, it isn't paid
 * once, or it has no set price, so the intro names no price rather than a
 * wrong one.
 */
export function sitePriceFrom(answer: unknown): string | null {
  if (isRecord(answer) && answer.success === false) return null;
  const body = isRecord(answer) && 'data' in answer ? answer.data : answer;
  const addOns =
    isRecord(body) && Array.isArray(body.addOns) ? body.addOns : [];
  const offer = addOns.find(
    (one) =>
      isRecord(one) &&
      Array.isArray(one.items) &&
      one.items.some(
        (item) =>
          isRecord(item) &&
          item.itemSlug === SITE_FEATURE &&
          item.itemKind === 'feature'
      )
  );
  // "Pay once": a lifetime add-on, or a one-time one that never runs out.
  if (
    !isRecord(offer) ||
    !(
      offer.shape === 'lifetime' ||
      (offer.shape === 'one_time' && !offer.validityDays)
    )
  )
    return null;
  const variants = Array.isArray(offer.pricingVariants)
    ? offer.pricingVariants.filter(isRecord)
    : [];
  const variant =
    variants.find((one) => String(one.currency).toLowerCase() === 'usd') ??
    variants[0];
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
