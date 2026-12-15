/**
 * Levuche's fee on a sale, as Buildbase's one fee rule holds it (plan D2,
 * #198). No fee number is ever written here or anywhere in the app: the
 * rule is read from Buildbase at run time (`selling.feeRule` on the
 * workspace's selling answer). Stripe's card fee estimate is the deploy's
 * setting `STRIPE_FEE_ESTIMATE` when set, else `STRIPE_ESTIMATE_DEFAULT`
 * below (Stripe's published US card rate, owner, 15 Dec 2026).
 *
 * TODO(Levuche/kit#20): once kit is released with `feeSplit`, move the app
 * to that tag and replace `feeSplitForNow` with kit's `feeSplit` (and
 * `toKitRule` with kit's own mapping, if it gains one), so the app, the
 * website and Buildbase's Money preview agree to the cent. Until then
 * `feeSplitForNow` follows kit's branch line by line (half-up rounding,
 * the fee never more than the sale, Stripe's estimate never more than
 * what's left), plus Buildbase's `maximum`, which kit's rule doesn't have.
 */

/** A minor-unit amount in one currency, as Buildbase writes one. */
export interface MinorAmount {
  currency: string;
  amount: number;
}

/** Buildbase's fee rule, as `selling.feeRule` answers it. */
export interface BuildbaseFeeRule {
  /** Basis points: 100 is one percent. */
  percentBps: number;
  fixed?: MinorAmount[];
  minimum?: MinorAmount[];
  maximum?: MinorAmount[];
}

/** Stripe's card fee as an estimate (screens say "about"). */
export interface StripeFeeEstimate {
  percentBps: number;
  /** Minor units of `currency`, for a sale in that currency. */
  fixedMinor: number;
  currency: string;
}

/** What a sale splits into, in minor units of `currency`. */
export interface FeeSplit {
  currency: string;
  buyerPays: number;
  fee: number;
  stripeFee: number;
  creatorGets: number;
}

const whole = (value: unknown, max = Number.MAX_SAFE_INTEGER) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= max;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function readAmounts(value: unknown): MinorAmount[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const amounts: MinorAmount[] = [];
  for (const one of value) {
    if (
      !isRecord(one) ||
      typeof one.currency !== 'string' ||
      !/^[a-zA-Z]{3}$/.test(one.currency) ||
      !whole(one.amount)
    )
      return null;
    amounts.push({
      currency: one.currency.toLowerCase(),
      amount: one.amount as number,
    });
  }
  return amounts.sort((a, b) => (a.currency < b.currency ? -1 : 1));
}

/**
 * Buildbase's fee rule from its answer, checked and put in one order, or
 * null when it takes no fee (`feeRule: null`). Throws on anything else, so
 * a screen never shows a made-up number.
 */
export function readFeeRule(value: unknown): BuildbaseFeeRule | null {
  if (value === null) return null;
  if (!isRecord(value) || !whole(value.percentBps, 10_000))
    throw new TypeError('Not a fee rule');
  const fixed = readAmounts(value.fixed);
  const minimum = readAmounts(value.minimum);
  const maximum = readAmounts(value.maximum);
  if (!fixed || !minimum || !maximum) throw new TypeError('Not a fee rule');
  return { percentBps: value.percentBps as number, fixed, minimum, maximum };
}

/** No fee: Buildbase's rule set to none. */
export const NO_FEE: BuildbaseFeeRule = {
  percentBps: 0,
  fixed: [],
  minimum: [],
  maximum: [],
};

/** The rule in one fixed order of keys, as text: what is hashed and kept. */
export function feeRuleText(rule: BuildbaseFeeRule | null): string {
  const one = readFeeRule(rule) ?? NO_FEE;
  return JSON.stringify({
    percentBps: one.percentBps,
    fixed: one.fixed,
    minimum: one.minimum,
    maximum: one.maximum,
  });
}

/** sha256 of `feeRuleText`, lower-case hex: the fee rule's version. */
export async function feeRuleHash(
  rule: BuildbaseFeeRule | null
): Promise<string> {
  const bytes = new TextEncoder().encode(feeRuleText(rule));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

/** A rule kept as `feeRuleText`, read back; null when it isn't one. */
export function parseFeeRule(text: string | null): BuildbaseFeeRule | null {
  if (!text) return null;
  try {
    return readFeeRule(JSON.parse(text)) ?? NO_FEE;
  } catch {
    return null;
  }
}

/**
 * Stripe's estimate from the deploy's `STRIPE_FEE_ESTIMATE` setting, a JSON
 * object `{ percentBps, fixedMinor, currency }`; null when it isn't set or
 * doesn't read. Most callers want `stripeEstimateFor`, which falls back to
 * the default below.
 */
export function readStripeEstimate(
  value: string | undefined
): StripeFeeEstimate | null {
  if (!value) return null;
  try {
    const given: unknown = JSON.parse(value);
    if (
      !isRecord(given) ||
      !whole(given.percentBps, 10_000) ||
      !whole(given.fixedMinor) ||
      typeof given.currency !== 'string' ||
      !/^[a-zA-Z]{3}$/.test(given.currency)
    )
      return null;
    return {
      percentBps: given.percentBps as number,
      fixedMinor: given.fixedMinor as number,
      currency: given.currency.toLowerCase(),
    };
  } catch {
    return null;
  }
}

/**
 * Stripe's US card rate as Levuche estimates it: 2.9% + 30 cents
 * (stripe.com/pricing, read 15 Dec 2026). It varies by card and country, so
 * every screen calls it an estimate. It rarely changes, so it lives here
 * rather than in each deploy's settings (owner, 15 Dec 2026).
 */
export const STRIPE_ESTIMATE_DEFAULT: StripeFeeEstimate = {
  percentBps: 290,
  fixedMinor: 30,
  currency: 'usd',
};

/**
 * The estimate every screen uses: the deploy's `STRIPE_FEE_ESTIMATE` when
 * it is set and reads, else `STRIPE_ESTIMATE_DEFAULT`. Production sets no
 * such setting, so without the default the sale card, Start selling and
 * Publish had no estimate to split a price with.
 */
export function stripeEstimateFor(setting: string | undefined) {
  return readStripeEstimate(setting) ?? STRIPE_ESTIMATE_DEFAULT;
}

/** `amount × bps / 10 000`, halves up, in exact integer arithmetic. */
function percentPart(amount: number, bps: number): number {
  const numerator = BigInt(amount) * BigInt(bps);
  const quotient = numerator / 10_000n;
  return Number(
    (numerator % 10_000n) * 2n >= 10_000n ? quotient + 1n : quotient
  );
}

/**
 * A rule's amount in the sale's currency, or null when it names none: a
 * fixed part or minimum named only in other currencies is none for this
 * sale, as Buildbase's rule keeps one per currency.
 */
const inCurrency = (amounts: MinorAmount[] | undefined, currency: string) =>
  amounts?.find((one) => one.currency === currency)?.amount ?? null;

/**
 * What a sale of `amount` minor units splits into, or null when it can't
 * be worked out honestly: no Stripe estimate, or a part of the rule or the
 * estimate in another currency than the sale's.
 *
 * TODO(Levuche/kit#20): replace with kit's `feeSplit`.
 */
export function feeSplitForNow(
  amount: number,
  currency: string,
  rule: BuildbaseFeeRule | null,
  estimate: StripeFeeEstimate | null
): FeeSplit | null {
  const code = currency.toLowerCase();
  if (!whole(amount) || !/^[a-z]{3}$/.test(code) || !estimate) return null;
  const one = rule ?? NO_FEE;
  if (estimate.fixedMinor > 0 && estimate.currency !== code) return null;
  if (amount === 0)
    return {
      currency: code,
      buyerPays: 0,
      fee: 0,
      stripeFee: 0,
      creatorGets: 0,
    };
  const raised = Math.max(
    percentPart(amount, one.percentBps) + (inCurrency(one.fixed, code) ?? 0),
    inCurrency(one.minimum, code) ?? 0
  );
  const capped = Math.min(raised, inCurrency(one.maximum, code) ?? raised);
  const fee = Math.min(amount, capped);
  const stripeFee = Math.min(
    amount - fee,
    percentPart(amount, estimate.percentBps) + estimate.fixedMinor
  );
  return {
    currency: code,
    buyerPays: amount,
    fee,
    stripeFee,
    creatorGets: amount - fee - stripeFee,
  };
}

/** Whether `next` takes more from any sale than `before` might. */
export function feeRises(
  before: BuildbaseFeeRule | null,
  next: BuildbaseFeeRule | null
): boolean {
  const a = before ?? NO_FEE;
  const b = next ?? NO_FEE;
  if (b.percentBps > a.percentBps) return true;
  const more = (from: MinorAmount[] = [], to: MinorAmount[] = []) =>
    to.some((part) => part.amount > (inCurrency(from, part.currency) ?? 0));
  if (more(a.fixed, b.fixed) || more(a.minimum, b.minimum)) return true;
  // A cap raised or taken away lets the fee grow; a new cap never does.
  return (a.maximum ?? []).some((part) => {
    const after = inCurrency(b.maximum, part.currency);
    return after === null || after > part.amount;
  });
}
