/*
 * How a fan of a page's affiliate program is paid (app#1018), as the page
 * where they joined shows it. Plain functions, so node's test runner loads
 * them; the screen is affiliates/join/[programId]/how-paid.tsx.
 */
import { LIMITS } from './owner-program-form.ts';

export type FanPayoutMethod = (typeof LIMITS.payoutMethods)[number];

/**
 * Where Stripe can pay a fan, from Levuche's US account: Stripe's list for
 * transfers to other countries, read 2026-12-24 at
 * https://docs.stripe.com/connect/cross-border-payouts. India isn't on it.
 */
export const STRIPE_PAYS_IN: readonly string[] =
  'AT AU BE BG CA CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IT LI LT LU LV MT NL NO PL PT RO SE SG SI SK US'.split(
    ' '
  );

/** Said for every country Stripe can't pay. */
export const ELSEWHERE = 'other';

/** The country box as it opens: theirs, "another country", or not chosen. */
export const countryChoice = (country: string | null): string =>
  country === null
    ? ''
    : STRIPE_PAYS_IN.includes(country)
      ? country
      : ELSEWHERE;

const isOurs = (one: string): one is FanPayoutMethod =>
  (LIMITS.payoutMethods as readonly string[]).includes(one);

/**
 * The ways to offer. A program that closed no longer says, and still pays
 * what it owes by the ways it had, so all of Levuche's are offered then and
 * Buildbase refuses one it never had.
 */
export function fanPayoutMethods(
  offered: readonly string[] | null | undefined
): FanPayoutMethod[] {
  const ours = (offered ?? []).filter(isOurs);
  return ours.length ? ours : [...LIMITS.payoutMethods];
}

/**
 * The way to show first: the one they saved, or PayPal for someone where
 * Stripe can't pay, or the program's own default.
 */
export function firstPayoutMethod(
  methods: readonly FanPayoutMethod[],
  saved: string | null | undefined,
  country: string | null
): FanPayoutMethod {
  const theirs = methods.find((one) => one === saved);
  if (theirs) return theirs;
  if (countryChoice(country) === ELSEWHERE && methods.includes('paypal'))
    return 'paypal';
  return methods[0];
}
