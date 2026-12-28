/**
 * A membership as its creator edits it (#346, #382), in Levuche's own form:
 * Buildbase's product form has no words for tiers with a monthly and a
 * yearly price. Pure: the form keeps a draft, `membershipDraftProblems`
 * checks it, and `withMembershipDraft` writes the item's content, which
 * Buildbase saves whole.
 *
 * What members already have is never taken out of the item. Once a
 * membership has been on sale, a price that changes is retired and a new one
 * takes its place, so members keep the price they joined at, and a tier that
 * goes is retired, so theirs goes on renewing.
 */
import { amountTyped, typedAmount } from './price-terms.ts';
import {
  MEMBERS_RESOURCE,
  MEMBERSHIP_PERIODS,
  MEMBERSHIP_TIERS_MAX,
  type MembershipPeriod,
  PERIOD_AXIS,
  PERK_MAX,
  PERKS_MAX,
  perksOf,
  TIER_AXIS,
  TIER_NAME_MAX,
  TRIAL_DAYS_MAX,
} from './memberships.ts';

type Fields = Record<string, unknown>;

/** A tier as the form edits it. */
export interface DraftTier {
  /** The tier axis's value; null until it's first saved. */
  id: string | null;
  name: string;
  /** What members get, one on each line. */
  perks: string;
  /** The prices as typed; an empty yearly price sells no year. */
  month: string;
  year: string;
}

export interface MembershipDraft {
  title: string;
  summary: string;
  refundPolicy: string;
  /** The free trial's days as typed; null when there is none. */
  trial: string | null;
  tiers: DraftTier[];
  /** What members read first in the members area and on their order. */
  welcome: string;
  /** An invite link only members see, such as a chat group's. */
  community: string;
}

/** The welcome message's most characters, as the form takes. */
export const WELCOME_MAX = 2000;

const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(isRecord);
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const same = (one: string, other: string) =>
  one.trim().toLowerCase() === other.trim().toLowerCase();

export const newTier = (): DraftTier => ({
  id: null,
  name: '',
  perks: '',
  month: '',
  year: '',
});

const on = (variant: Fields, axis: string) =>
  isRecord(variant.optionValues) ? text(variant.optionValues[axis]) : '';
const active = (variant: Fields | undefined) =>
  list(variant?.prices).find((one) => one.retired !== true);
const tierValues = (item: Fields) =>
  list(list(item.options).find((one) => one.id === TIER_AXIS)?.values);

/** The item as the form edits it; a new membership's first tier when empty. */
export function membershipDraftOf(item: Fields | null): MembershipDraft {
  const variants = list(item?.variants);
  const typed = (price: Fields | undefined) =>
    price && typeof price.amount === 'number'
      ? amountTyped(price.amount, text(price.currency) || 'usd')
      : '';
  const tiers = tierValues(item ?? {})
    .filter((one) => one.retired !== true)
    .map((value): DraftTier => {
      const of = (period: MembershipPeriod) =>
        variants.find(
          (one) =>
            on(one, TIER_AXIS) === value.id && on(one, PERIOD_AXIS) === period
        );
      return {
        id: text(value.id),
        name: text(value.label),
        perks: perksOf(of('month')?.terms).join('\n'),
        month: typed(active(of('month'))),
        year: typed(active(of('year'))),
      };
    });
  const trial = variants
    .map((one) => active(one)?.recurring)
    .map((one) => (isRecord(one) ? one.trialDays : null))
    .find((one) => typeof one === 'number');
  const benefits = list(item?.benefits);
  return {
    title: text(item?.title),
    summary: text(item?.summary),
    refundPolicy: text(item?.refundPolicy),
    trial: typeof trial === 'number' ? String(trial) : null,
    tiers: tiers.length ? tiers : [newTier()],
    welcome: text(benefits.find((one) => one.kind === 'message')?.text),
    community: text(benefits.find((one) => one.kind === 'link')?.url),
  };
}

/** The trial in days, 0 for none, null when typed wrong. */
export function trialOf(draft: Pick<MembershipDraft, 'trial'>): number | null {
  if (draft.trial === null) return 0;
  const typed = draft.trial.trim();
  const days = /^\d{1,2}$/.test(typed) ? Number(typed) : 0;
  return days >= 1 && days <= TRIAL_DAYS_MAX ? days : null;
}

/** An invite link as it's kept, '' for none, null when it isn't one. */
export function communityOf(typed: string): string | null {
  const link = typed.trim();
  if (!link) return '';
  try {
    const url = new URL(link);
    return url.protocol === 'https:' && !url.username && !/\s/.test(link)
      ? link
      : null;
  } catch {
    return null;
  }
}

export interface TierProblems {
  /** `missing`, or `same` as another tier's. */
  name: 'missing' | 'same' | null;
  month: boolean;
  year: boolean;
  /** Too many lines, or one too long. */
  perks: boolean;
}

export interface MembershipDraftProblems {
  title: boolean;
  trial: boolean;
  community: boolean;
  tiers: TierProblems[];
}

/** What stops the draft being saved, or null when nothing does. */
export function membershipDraftProblems(
  draft: MembershipDraft,
  currency: string
): MembershipDraftProblems | null {
  const price = (typed: string) => (typedAmount(typed, currency) ?? 0) > 0;
  const found: MembershipDraftProblems = {
    title: !draft.title.trim(),
    trial: trialOf(draft) === null,
    community: communityOf(draft.community) === null,
    tiers: draft.tiers.map((tier, at) => {
      const lines = tier.perks.split('\n').filter((one) => one.trim());
      return {
        name: !tier.name.trim()
          ? 'missing'
          : draft.tiers.some((one, n) => n < at && same(one.name, tier.name))
            ? 'same'
            : null,
        month: !price(tier.month),
        year: Boolean(tier.year.trim()) && !price(tier.year),
        perks:
          lines.length > PERKS_MAX ||
          lines.some((one) => one.trim().length > PERK_MAX),
      };
    }),
  };
  return found.title ||
    found.trial ||
    found.community ||
    found.tiers.some((one) => one.name || one.month || one.year || one.perks)
    ? found
    : null;
}

/** What one period of a tier should cost, as Buildbase's price has it. */
interface Wanted {
  amount: number;
  currency: string;
  interval: MembershipPeriod;
  trialDays: number;
}

const isWanted = (price: Fields, want: Wanted) => {
  const every = isRecord(price.recurring) ? price.recurring : {};
  return (
    price.mode === 'fixed' &&
    price.amount === want.amount &&
    price.currency === want.currency &&
    every.interval === want.interval &&
    (every.intervalCount ?? 1) === 1 &&
    (every.trialDays ?? 0) === want.trialDays &&
    !every.intro &&
    !every.endAfterPayments
  );
};

const retire = (price: Fields): Fields => ({ ...price, retired: true });

/**
 * A variant's prices with the wanted one on sale and no other. One already
 * right stays; one from before that is right again comes back; otherwise a
 * new one takes the place of what's there, which is kept retired when
 * someone may be paying it.
 */
function pricesFor(
  prices: Fields[],
  want: Wanted,
  { kept, newId }: { kept: (price: Fields) => boolean; newId: () => string }
): Fields[] {
  const right =
    prices.find((one) => one.retired !== true && isWanted(one, want)) ??
    prices.find((one) => isWanted(one, want));
  const others = prices
    .filter((one) => one !== right)
    .filter((one) => one.retired === true || kept(one))
    .map(retire);
  if (right) {
    const { retired: _was, ...now } = right;
    return [now, ...others];
  }
  return [
    {
      id: newId(),
      currency: want.currency,
      mode: 'fixed',
      amount: want.amount,
      recurring: {
        interval: want.interval,
        ...(want.trialDays ? { trialDays: want.trialDays } : {}),
      },
    },
    ...others,
  ];
}

/** A label nothing else on the axis has, within Buildbase's length. */
function freeLabel(label: string, taken: string[]): string {
  if (!taken.some((one) => same(one, label))) return label;
  for (let n = 1; ; n += 1) {
    const end = n === 1 ? ' (old)' : ` (old ${n})`;
    const next = `${label.slice(0, TIER_NAME_MAX - end.length)}${end}`;
    if (!taken.some((one) => same(one, next))) return next;
  }
}

/**
 * Where a tier's yearly variant goes when the tier stops selling a year:
 * Buildbase wants a price on sale on every variant of a tier on sale, so the
 * variant moves to a retired tier of its own, named after the tier it was.
 */
export const oldYearOf = (tierId: string) => `${tierId}-y`;
/** The tier a variant's tier value stands for, its own or the one it left. */
export const tierIdOf = (value: string) => value.replace(/-y$/, '');

/**
 * The item's content with the draft in it, or null when the draft has a
 * problem. `published` is whether the item was ever on sale: from then on
 * nothing leaves it, since a member may have moved to a price without
 * Buildbase marking it sold.
 */
export function withMembershipDraft(
  content: Fields,
  draft: MembershipDraft,
  {
    workspaceId,
    currency,
    published = false,
    soldPriceIds = [],
    newId,
  }: {
    workspaceId: string;
    currency: string;
    published?: boolean;
    soldPriceIds?: readonly string[];
    newId: (prefix: string) => string;
  }
): Fields | null {
  if (
    membershipDraftProblems(draft, currency) ||
    !draft.tiers.length ||
    draft.tiers.length > MEMBERSHIP_TIERS_MAX
  )
    return null;
  const trialDays = trialOf(draft)!;
  const sold = new Set(soldPriceIds);
  const kept = (price: Fields) => published || sold.has(text(price.id));
  const keptVariant = (variant: Fields) =>
    list(variant.prices).some((one) => one.retired === true || kept(one));

  const before = tierValues(content);
  const oldVariants = list(content.variants).filter(
    (one) => on(one, TIER_AXIS) && on(one, PERIOD_AXIS)
  );
  // A tier that comes back under its old name is the same tier again.
  const used = new Set(draft.tiers.flatMap((one) => (one.id ? [one.id] : [])));
  const tiers = draft.tiers.map((tier) => {
    const back =
      tier.id === null
        ? before.find(
            (one) =>
              one.retired === true &&
              !used.has(text(one.id)) &&
              !text(one.id).endsWith('-y') &&
              same(text(one.label), tier.name)
          )
        : undefined;
    const id = tier.id ?? (back ? text(back.id) : newId('t'));
    used.add(id);
    return { ...tier, id, name: tier.name.trim().slice(0, TIER_NAME_MAX) };
  });

  const variants: Fields[] = [];
  const placed = new Set<unknown>();
  const moved: { id: string; label: string }[] = [];
  tiers.forEach((tier, at) => {
    const terms = perksOf(tier.perks).join('\n');
    for (const period of MEMBERSHIP_PERIODS) {
      const here = oldVariants.find(
        (one) =>
          on(one, TIER_AXIS) === tier.id && on(one, PERIOD_AXIS) === period
      );
      const away =
        period === 'year'
          ? oldVariants.find((one) => on(one, TIER_AXIS) === oldYearOf(tier.id))
          : undefined;
      const was = here ?? away;
      const typed = tier[period].trim();
      if (!typed) {
        // The year stops selling: its members keep the variant they have.
        if (here && keptVariant(here)) {
          placed.add(here);
          moved.push({ id: oldYearOf(tier.id), label: `${tier.name} yearly` });
          variants.push({
            ...here,
            optionValues: {
              [TIER_AXIS]: oldYearOf(tier.id),
              [PERIOD_AXIS]: period,
            },
            prices: list(here.prices).map(retire),
          });
        } else if (here) placed.add(here);
        continue;
      }
      if (was) placed.add(was);
      const { terms: _terms, benefitIds: _some, ...rest } = was ?? {};
      variants.push({
        ...rest,
        id: was ? was.id : newId('v'),
        optionValues: { [TIER_AXIS]: tier.id, [PERIOD_AXIS]: period },
        rank: at * 2 + (period === 'year' ? 1 : 0),
        prices: pricesFor(
          list(was?.prices),
          {
            amount: typedAmount(typed, currency)!,
            currency,
            interval: period,
            trialDays,
          },
          { kept, newId: () => newId('p') }
        ),
        stock: { mode: 'none' },
        ...(terms ? { terms } : {}),
      });
    }
  });
  // The tiers that went, for the members who have them.
  for (const one of oldVariants)
    if (!placed.has(one) && keptVariant(one))
      variants.push({ ...one, prices: list(one.prices).map(retire) });
  // Ranks are each used once: what's on sale comes first.
  const ranked = variants.map((one, at) =>
    list(one.prices).some((price) => price.retired !== true)
      ? one
      : { ...one, rank: 100 + at }
  );

  const values: Fields[] = tiers.map((one) => ({
    id: one.id,
    label: one.name,
  }));
  const names = () => values.map((one) => text(one.label));
  for (const one of [...before, ...moved]) {
    if (values.some((value) => value.id === one.id)) continue;
    // A value nobody can have bought leaves with its variants.
    if (
      !ranked.some((variant) => on(variant, TIER_AXIS) === one.id) &&
      !published
    )
      continue;
    values.push({
      id: one.id,
      label: freeLabel(text(one.label).slice(0, TIER_NAME_MAX), names()),
      retired: true,
    });
  }

  const benefits = list(content.benefits);
  const of = (kind: string) => benefits.find((one) => one.kind === kind);
  const welcome = draft.welcome.trim().slice(0, WELCOME_MAX);
  const community = communityOf(draft.community)!;
  const summary = draft.summary.trim();
  const refundPolicy = draft.refundPolicy.trim();
  const { summary: _s, refundPolicy: _r, ...others } = content;
  return {
    ...others,
    title: draft.title.trim(),
    ...(summary ? { summary } : {}),
    ...(refundPolicy ? { refundPolicy } : {}),
    options: [
      { id: TIER_AXIS, name: 'Tier', values },
      {
        id: PERIOD_AXIS,
        name: 'Billing',
        values: [
          { id: 'month', label: 'Monthly' },
          { id: 'year', label: 'Yearly' },
        ],
      },
    ],
    variants: ranked,
    benefits: [
      {
        id: text(of('access')?.id) || newId('b'),
        kind: 'access',
        resourceType: MEMBERS_RESOURCE,
        resourceId: workspaceId,
      },
      ...(welcome
        ? [
            {
              ...(of('message') ?? { id: newId('b'), kind: 'message' }),
              text: welcome,
            },
          ]
        : []),
      ...(community
        ? [
            {
              ...(of('link') ?? { id: newId('b'), kind: 'link' }),
              url: community,
            },
          ]
        : []),
    ],
  };
}
