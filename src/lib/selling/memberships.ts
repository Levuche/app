/**
 * Memberships a creator sells (#346): a Membership section sells one item
 * of Buildbase's `membership` type, with 1 to 4 tiers paid by the month
 * and, if the creator wants, by the year, and an optional free trial. Pure,
 * so the app, the sites Worker and node's test runner share it.
 *
 * Buildbase takes one price per currency on a variant, so each tier's month
 * and year are two variants of the item, named by its two option axes
 * (`tier` and `period`). A member moves between tiers of the same period;
 * from monthly to yearly they cancel and join again.
 *
 * Put on sale confirms all of it at once (`SaleCard.membership`, kept as
 * one text by `membershipText`), so a changed tier, price, perk or trial
 * asks for a new press, as a new price does.
 */

/** Buildbase's item type for memberships. */
export const MEMBERSHIP_TYPE = 'membership';
/** ui's section that sells one. */
export const MEMBERSHIP_TABLE = 'pricing-table';

/** The most tiers, as ui's PricingTable draws side by side. */
export const MEMBERSHIP_TIERS_MAX = 4;
/** The longest free trial, as the item type's `trialDaysMax`. */
export const TRIAL_DAYS_MAX = 30;
/** What a tier includes: how many lines, and how long each may be. */
export const PERKS_MAX = 12;
export const PERK_MAX = 120;
/** A tier's longest name, as Buildbase's option value label. */
export const TIER_NAME_MAX = 40;

/** The item's option axes and the period axis's values. */
export const TIER_AXIS = 'tier';
export const PERIOD_AXIS = 'period';
export const MEMBERSHIP_PERIODS = ['month', 'year'] as const;
export type MembershipPeriod = (typeof MEMBERSHIP_PERIODS)[number];

/**
 * What a membership gives in Buildbase's words: access to this page's
 * members area. A course gives another resource type the same way.
 */
export const MEMBERS_RESOURCE = 'levuche_members';

/** What members read when the creator wrote no welcome. */
export const MEMBERS_THANKS = 'Thank you for joining.';

/**
 * The welcome and the group's invite as the one `message` a membership
 * gives: the welcome, then the link on a line of its own.
 */
export const membersNote = ({
  welcome,
  community,
}: {
  welcome: string;
  community: string;
}) =>
  [welcome.trim() || MEMBERS_THANKS, community].filter(Boolean).join('\n\n');

/** The two read back from it; null for one the creator didn't write. */
export function readMembersNote(note: unknown): {
  welcome: string | null;
  community: string | null;
} {
  const lines = typeof note === 'string' ? note.trim().split('\n') : [];
  const last = lines.at(-1)?.trim() ?? '';
  const community = /^https:\/\/\S+$/.test(last) && URL.canParse(last);
  const welcome = (community ? lines.slice(0, -1) : lines).join('\n').trim();
  return {
    welcome: welcome && welcome !== MEMBERS_THANKS ? welcome : null,
    community: community ? last : null,
  };
}

/** One period of a tier: a variant of the item at its price. */
export interface MembershipPrice {
  variantId: string;
  priceId: string;
  /** What each period costs, in minor units. */
  amount: number;
}

export interface MembershipTier {
  /** The tier axis's value: the same through renames and moves. */
  id: string;
  name: string;
  /** What members get, a line each. */
  perks: string[];
  month: MembershipPrice;
  year?: MembershipPrice;
}

/** What a membership sells, as its sale card confirms it. */
export interface MembershipTerms {
  /** Free days before the first payment; 0 for none. */
  trialDays: number;
  /** Lowest tier first, as the creator ordered them. */
  tiers: MembershipTier[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const ID = /^[A-Za-z0-9_-]{1,64}$/;

const list = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(isRecord);

const wholeIn = (value: unknown, least: number, most: number) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= least &&
  value <= most
    ? value
    : null;

/** A tier's perks from its variant's text, one on each line. */
export const perksOf = (text: unknown): string[] =>
  typeof text === 'string'
    ? text
        .split('\n')
        .map((one) => one.trim().slice(0, PERK_MAX))
        .filter(Boolean)
        .slice(0, PERKS_MAX)
    : [];

/** A price a membership can sell: fixed, each month or each year. */
function readPeriodPrice(
  variant: Record<string, unknown>,
  period: MembershipPeriod
): { price: MembershipPrice; currency: string; trialDays: number } | null {
  const price = list(variant.prices).find((one) => one.retired !== true);
  if (!price || price.mode !== 'fixed' || !isRecord(price.recurring))
    return null;
  const every = price.recurring;
  if (
    every.interval !== period ||
    (every.intervalCount ?? 1) !== 1 ||
    // A first price or an end the page has no words for.
    every.intro ||
    every.endAfterPayments
  )
    return null;
  const amount = wholeIn(price.amount, 1, Number.MAX_SAFE_INTEGER);
  const trialDays = wholeIn(every.trialDays ?? 0, 0, TRIAL_DAYS_MAX);
  const variantId = String(variant.id ?? '');
  const priceId = String(price.id ?? '');
  if (
    amount === null ||
    trialDays === null ||
    !ID.test(variantId) ||
    !ID.test(priceId)
  )
    return null;
  return {
    price: { variantId, priceId, amount },
    currency: String(price.currency ?? '').toLowerCase(),
    trialDays,
  };
}

/** The option value a variant names on an axis. */
const valueOn = (variant: Record<string, unknown>, axis: string) =>
  isRecord(variant.optionValues) ? variant.optionValues[axis] : undefined;

/**
 * What a membership item sells, from Buildbase's item (items.get), or null
 * when it isn't one a page can sell: 1 to 4 tiers with different names,
 * each with a monthly price above 0 and maybe a yearly one, all in one
 * currency with one free trial. A tier the creator took away is still in
 * the item for the members who have it, with nothing to sell: left out.
 */
export function readMembership(body: unknown): MembershipTerms | null {
  if (!isRecord(body) || body.typeKey !== MEMBERSHIP_TYPE) return null;
  const axis = list(body.options).find((one) => one.id === TIER_AXIS);
  const offered = list(axis?.values).filter((one) => one.retired !== true);
  if (!offered.length || offered.length > MEMBERSHIP_TIERS_MAX) return null;
  const variants = list(body.variants);
  const tiers: MembershipTier[] = [];
  let currency: string | null = null;
  let trialDays: number | null = null;
  for (const value of offered) {
    const id = String(value.id ?? '');
    const name =
      typeof value.label === 'string'
        ? value.label.trim().slice(0, TIER_NAME_MAX)
        : '';
    if (!ID.test(id) || !name) return null;
    if (tiers.some((one) => one.name.toLowerCase() === name.toLowerCase()))
      return null;
    const of = (period: MembershipPeriod) =>
      variants.find(
        (one) =>
          valueOn(one, TIER_AXIS) === id &&
          valueOn(one, PERIOD_AXIS) === period &&
          list(one.prices).some((price) => price.retired !== true)
      );
    const monthly = of('month');
    const yearly = of('year');
    const month = monthly && readPeriodPrice(monthly, 'month');
    const year = yearly && readPeriodPrice(yearly, 'year');
    if (!month || (yearly && !year)) return null;
    for (const one of year ? [month, year] : [month]) {
      if (currency !== null && one.currency !== currency) return null;
      if (trialDays !== null && one.trialDays !== trialDays) return null;
      ({ currency, trialDays } = one);
    }
    tiers.push({
      id,
      name,
      perks: perksOf(monthly.terms),
      month: month.price,
      ...(year ? { year: year.price } : {}),
    });
  }
  return { trialDays: trialDays ?? 0, tiers };
}

const priceText = (one: MembershipPrice) => ({
  variantId: one.variantId,
  priceId: one.priceId,
  amount: one.amount,
});

/**
 * The terms as one text, always written the same way, so two of them
 * compare by it: what sale_confirmations keeps and cardCurrent compares.
 */
export const membershipText = (terms: MembershipTerms): string =>
  JSON.stringify({
    trialDays: terms.trialDays,
    tiers: terms.tiers.map((one) => ({
      id: one.id,
      name: one.name,
      perks: one.perks,
      month: priceText(one.month),
      ...(one.year ? { year: priceText(one.year) } : {}),
    })),
  });

/** The most characters a kept text may have, as the table's CHECK. */
export const MEMBERSHIP_TEXT_MAX = 20000;

const isPrice = (value: unknown) =>
  isRecord(value) &&
  ID.test(String(value.variantId)) &&
  ID.test(String(value.priceId)) &&
  wholeIn(value.amount, 1, Number.MAX_SAFE_INTEGER) !== null;

/**
 * The terms a kept or posted text holds, or null when it isn't exactly
 * what membershipText writes for terms a page can sell.
 */
export function readMembershipText(text: unknown): MembershipTerms | null {
  if (typeof text !== 'string' || text.length > MEMBERSHIP_TEXT_MAX)
    return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  const tiers = list(raw.tiers);
  if (
    wholeIn(raw.trialDays, 0, TRIAL_DAYS_MAX) === null ||
    !tiers.length ||
    tiers.length > MEMBERSHIP_TIERS_MAX ||
    !tiers.every(
      (one) =>
        ID.test(String(one.id)) &&
        typeof one.name === 'string' &&
        one.name !== '' &&
        one.name.length <= TIER_NAME_MAX &&
        Array.isArray(one.perks) &&
        one.perks.length <= PERKS_MAX &&
        one.perks.every(
          (perk) => typeof perk === 'string' && perk.length <= PERK_MAX
        ) &&
        isPrice(one.month) &&
        (one.year === undefined || isPrice(one.year))
    )
  )
    return null;
  const terms = raw as unknown as MembershipTerms;
  return membershipText(terms) === text ? terms : null;
}

/** The terms a sale card confirmed, or null when it sells no membership. */
export const membershipOf = (
  card: { typeKey: string; membership?: string | null } | null | undefined
): MembershipTerms | null =>
  card?.typeKey === MEMBERSHIP_TYPE
    ? readMembershipText(card.membership)
    : null;

/** A tier and period a buyer can join. */
export interface MembershipPlan extends MembershipPrice {
  tier: MembershipTier;
  period: MembershipPeriod;
}

/** Every tier and period on sale: a tier's month, then its year. */
export const plansOf = (terms: MembershipTerms): MembershipPlan[] =>
  terms.tiers.flatMap((tier) =>
    MEMBERSHIP_PERIODS.flatMap((period) => {
      const price = tier[period];
      return price ? [{ ...price, tier, period }] : [];
    })
  );

/** The plan a buyer picked, or null when it isn't one of them. */
export const planOf = (
  terms: MembershipTerms,
  variantId: unknown
): MembershipPlan | null => {
  const plans = plansOf(terms);
  return (
    plans.find((one) => one.variantId === variantId) ??
    // One plan has nothing to pick.
    (plans.length === 1 && !variantId ? plans[0] : null)
  );
};

/** The lowest monthly price: "From $5.00 a month" where one line is said. */
export const lowestMonth = (terms: MembershipTerms): MembershipTier =>
  terms.tiers.reduce((low, one) =>
    one.month.amount < low.month.amount ? one : low
  );
