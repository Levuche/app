/**
 * How a service (#348) reads: its price, packages, deposit and delivery
 * time as the section, the sale card and the picker show them. Pure words
 * from what its sale card confirms (services.ts), so a live page shows
 * what the creator confirmed and nothing newer.
 */
import { formatPrice } from '../billing.ts';
import { lowestMonth, type MembershipTerms, plansOf } from './memberships.ts';
import { priceWords, type PriceTerms } from './price-terms.ts';
import { lowestTier, payNow, type ServiceTerms } from './services.ts';

/** The words a deposit takes, from selling-copy.ts. */
export interface DepositWords {
  /** One amount for every package: "$20.00 now, the rest when it's ready". */
  amount: (now: string) => string;
  /** The same share of prices that differ: "50% now, …". */
  share: (percent: string) => string;
}

/** Whether a service's packages cost different amounts. */
export const pricesDiffer = (terms: ServiceTerms) =>
  new Set(terms.tiers.map((one) => one.amount)).size > 1;

/**
 * The deposit in one line for the section, or null when there is none to
 * say: nothing when only some packages take one or their shares differ,
 * since the buy page says each package's own.
 */
export function depositLine(
  terms: ServiceTerms,
  currency: string,
  words: DepositWords
): string | null {
  const [first] = terms.tiers;
  if (
    first.depositBps === null ||
    terms.tiers.some((one) => one.depositBps !== first.depositBps)
  )
    return null;
  return pricesDiffer(terms)
    ? words.share(String(first.depositBps / 100))
    : words.amount(formatPrice({ amount: payNow(first).now, currency }));
}

/** What ui's ServiceCard takes from the app for a service. */
export function serviceCardProps(
  terms: ServiceTerms,
  currency: string,
  words: DepositWords
): {
  price: string;
  tiers?: { name: string; price: string }[];
  deliveryDays: number;
  deposit?: string;
} {
  const money = (amount: number) => formatPrice({ amount, currency });
  const deposit = depositLine(terms, currency, words);
  return {
    price: money(lowestTier(terms).amount),
    ...(terms.tiers.length > 1
      ? {
          tiers: terms.tiers.map((one) => ({
            name: one.name,
            price: money(one.amount),
          })),
        }
      : {}),
    deliveryDays: terms.days,
    ...(deposit ? { deposit } : {}),
  };
}

/**
 * A product's price for its creator: priceWords, but "From $40.00" for a
 * service whose packages cost different amounts, and "$5.00 a month" or
 * "From $5.00 a month" for a membership (#346).
 */
export function productPriceWords(
  product: Partial<PriceTerms> & {
    amount: number;
    currency: string;
    service?: ServiceTerms | null;
    membership?: MembershipTerms | null;
  },
  words: {
    payWhatYouWant: (least: string) => string;
    free: string;
    from: (least: string) => string;
    aMonth: (price: string) => string;
  }
): string {
  const { service, membership } = product;
  if (membership) {
    const least = words.aMonth(
      formatPrice({
        amount: lowestMonth(membership).month.amount,
        currency: product.currency,
      })
    );
    return plansOf(membership).length > 1 ? words.from(least) : least;
  }
  return service && pricesDiffer(service)
    ? words.from(
        formatPrice({
          amount: lowestTier(service).amount,
          currency: product.currency,
        })
      )
    : priceWords(product, words);
}
