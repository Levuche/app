/**
 * How a membership (#346) reads: its tiers, prices, free trial and renewal
 * as the section, the sale card and the buy page show them. Pure words from
 * what its sale card confirms (memberships.ts), so a live page shows what
 * the creator confirmed and nothing newer.
 */
import { formatPrice } from '../billing.ts';
import {
  type MembershipPeriod,
  type MembershipPlan,
  type MembershipPrice,
  type MembershipTerms,
} from './memberships.ts';

/** The words a membership takes, from selling-copy.ts. */
export interface MembershipLines {
  /** "$5.00 a month", "$50.00 a year". */
  every: Readonly<Record<MembershipPeriod, (price: string) => string>>;
  trial: (days: number) => string;
  /** How it goes on, under a plan's price. */
  renews: Readonly<Record<MembershipPeriod, string>>;
}

/** What one payment of a plan costs, in words: "$5.00 a month". */
export const planPrice = (
  plan: Pick<MembershipPlan, 'amount' | 'period'>,
  currency: string,
  words: Pick<MembershipLines, 'every'>
) => words.every[plan.period](formatPrice({ amount: plan.amount, currency }));

/** Which plan a Join link opens the buy page on. */
export const PLAN_FIELD = 'plan';
export const joinHref = (buyHref: string, variantId: string) =>
  `${buyHref}${buyHref.includes('?') ? '&' : '?'}${PLAN_FIELD}=${variantId}`;

/**
 * The tiers as ui's PricingTable takes them. With `buyHref` each plan links
 * to its own buy page; without one nothing on it can be joined.
 */
export function membershipPlans(
  terms: MembershipTerms,
  currency: string,
  words: MembershipLines,
  buyHref?: string
) {
  const money = (amount: number) => formatPrice({ amount, currency });
  const trial = terms.trialDays ? words.trial(terms.trialDays) : undefined;
  const joins = (price: MembershipPrice) =>
    buyHref ? joinHref(buyHref, price.variantId) : undefined;
  return terms.tiers.map((tier) => ({
    name: tier.name,
    perks: tier.perks,
    price: money(tier.month.amount),
    amount: tier.month.amount,
    buyHref: joins(tier.month),
    trialLine: trial,
    renewsLine: words.renews.month,
    ...(tier.year
      ? {
          yearlyPrice: money(tier.year.amount),
          yearlyAmount: tier.year.amount,
          yearlyBuyHref: joins(tier.year),
          yearlyTrialLine: trial,
          yearlyRenewsLine: words.renews.year,
        }
      : {}),
  }));
}
