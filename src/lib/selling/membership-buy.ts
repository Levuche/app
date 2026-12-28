/**
 * The buy page of a membership (#382): the tiers and periods to pick from,
 * how it renews, the box that says yes to it, and the check of what the
 * buyer sent back. Only what the Put on sale press confirmed is shown or
 * sold. Pure, so the sites Worker, the creator's preview and the tests
 * share it.
 */
import type { MembershipLines } from './membership-words.ts';
import { PLAN_FIELD, planPrice } from './membership-words.ts';
import {
  type MembershipPlan,
  type MembershipTerms,
  planOf,
  plansOf,
} from './memberships.ts';

/** The form's field for the tier and period, as ui's choices post it. */
export const PICKED_FIELD = 'variant';
/** ui's one required box: a membership can't be sold without this yes. */
export const RENEWS_FIELD = 'euConsent';
/** The yes, as buyer_consents keeps it (BUYER_CONSENTS). */
export const RENEWS_CONSENT = 'renews' as const;
/**
 * The version of the box's words (BUYER_SELLING_WORDS.membership.buy.agree).
 * Raise it when they change, so each yes names the words it was given to.
 */
export const RENEWS_WORDING_VERSION = '1';
/**
 * On a form drawn for someone who had their free trial here: they've read
 * that they pay today, so the next press goes on.
 */
export const NO_TRIAL_FIELD = 'no-trial';

/** The buy page's words for a membership, from selling-copy.ts. */
export interface MembershipBuyWords extends MembershipLines {
  buy: {
    plans: string;
    plan: (tier: string, period: MembershipPlan['period']) => string;
    /** Under the plans: the trial, when it's charged and how to stop. */
    trial: (days: number) => string;
    noTrial: string;
    paysToday: string;
    stop: string;
    /** The box's words, by the only plan's price; null with several. */
    agree: (
      seller: string,
      price: string | null,
      trialDays: number | string
    ) => string;
  };
}

/** What the buy page draws for a membership. */
export interface MembershipSummary {
  choices?: {
    label: string;
    options: { value: string; name: string; price: string }[];
    selected?: string;
  };
  /** How it's charged and how to stop, in a line or two. */
  line: string;
  /** What ticking the box agrees to. */
  agree: string;
  /** Drawn for someone who pays today, trial or not. */
  noTrial?: true;
}

export interface MembershipValues {
  variant?: string;
  /** They had their trial: said on the form, and posted back with it. */
  noTrial?: true;
}
export interface MembershipInvalid {
  variant?: boolean;
  /** The box wasn't ticked. */
  agree?: boolean;
}

/** The free days this form offers: none for someone who had theirs. */
export const trialFor = (
  terms: Pick<MembershipTerms, 'trialDays'>,
  noTrial?: boolean
) => (noTrial ? 0 : terms.trialDays);

/** The box's words for these terms, as the page draws them. */
export function agreeText(
  terms: MembershipTerms,
  currency: string,
  words: MembershipBuyWords,
  seller: string,
  noTrial = false
): string {
  const plans = plansOf(terms);
  return words.buy.agree(
    seller,
    plans.length === 1 ? planPrice(plans[0], currency, words) : null,
    trialFor(terms, noTrial)
  );
}

export function membershipSummary(
  terms: MembershipTerms,
  currency: string,
  words: MembershipBuyWords,
  seller: string,
  { variant, noTrial }: MembershipValues = {}
): MembershipSummary {
  const plans = plansOf(terms);
  const days = trialFor(terms, noTrial);
  return {
    ...(plans.length > 1
      ? {
          choices: {
            label: words.buy.plans,
            options: plans.map((plan) => ({
              value: plan.variantId,
              name: words.buy.plan(plan.tier.name, plan.period),
              price: planPrice(plan, currency, words),
            })),
            ...(plans.some((plan) => plan.variantId === variant)
              ? { selected: variant }
              : {}),
          },
        }
      : {}),
    line: [
      noTrial && terms.trialDays ? words.buy.noTrial : '',
      days ? words.buy.trial(days) : words.buy.paysToday,
      words.buy.stop,
    ]
      .filter(Boolean)
      .join(' '),
    agree: agreeText(terms, currency, words, seller, noTrial),
    ...(noTrial ? { noTrial: true as const } : {}),
  };
}

/** The plan a Join link opened the page on, or none. */
export const pickedIn = (
  url: URL,
  terms: MembershipTerms
): MembershipValues => {
  const plan = planOf(terms, url.searchParams.get(PLAN_FIELD) ?? '');
  return plan ? { variant: plan.variantId } : {};
};

const typed = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * What a buyer sent for a membership: the plan they picked, or what's
 * wrong, with what they picked to draw the form again. A price or a trial
 * in the form is never read.
 */
export function readMembershipForm(
  form: FormData,
  terms: MembershipTerms
):
  | { plan: MembershipPlan; values: MembershipValues }
  | { invalid: MembershipInvalid; values: MembershipValues } {
  const picked = typed(form.get(PICKED_FIELD)).slice(0, 64);
  const plan = planOf(terms, picked);
  const values: MembershipValues = {
    ...(picked ? { variant: picked } : {}),
    ...(form.get(NO_TRIAL_FIELD) === 'yes' ? { noTrial: true } : {}),
  };
  const yes = form.get(RENEWS_FIELD) === 'yes';
  if (!plan || !yes)
    return {
      invalid: {
        ...(plan ? {} : { variant: true }),
        ...(yes ? {} : { agree: true }),
      },
      values,
    };
  return { plan, values };
}
