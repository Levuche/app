/**
 * The worked fee example on Start selling (#187): one made-up sale, split
 * by kit's `feeSplit` (@levuche/kit 0.4.1) with Levuche's fee rule as
 * Buildbase holds it and Stripe's estimate from the deploy's settings, so
 * it shows the same numbers as levuche.com/fees and every other screen.
 *
 * The example sale is the deploy's `SELLING_FEE_EXAMPLE` setting, a JSON
 * object `{ amountMinor, currency }` (minor units: cents for USD), when set,
 * else `EXAMPLE_SALE_DEFAULT` below, one of the prices levuche.com/fees
 * shows. Without the fee rule, no example is shown and the page says so.
 */
import {
  type FeeRule,
  type FeeSplit,
  feeRuleFor,
  feeShare,
  feeSplit,
} from '@levuche/kit';
import type { BuildbaseFeeRule, StripeFeeEstimate } from './fees.ts';

/** The example sale from the deploy's settings. */
export interface FeeExampleSale {
  amountMinor: number;
  currency: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The example sale when the deploy sets none: $10, as on levuche.com/fees. */
export const EXAMPLE_SALE_DEFAULT: FeeExampleSale = {
  amountMinor: 1000,
  currency: 'usd',
};

/** The example sale to show: the deploy's setting, else the default. */
export function exampleSaleFor(setting: string | undefined): FeeExampleSale {
  return readFeeExample(setting) ?? EXAMPLE_SALE_DEFAULT;
}

/** `SELLING_FEE_EXAMPLE`, read; null when it isn't set or doesn't read. */
export function readFeeExample(
  value: string | undefined
): FeeExampleSale | null {
  if (!value) return null;
  try {
    const given: unknown = JSON.parse(value);
    if (
      !isRecord(given) ||
      typeof given.amountMinor !== 'number' ||
      !Number.isSafeInteger(given.amountMinor) ||
      given.amountMinor <= 0 ||
      typeof given.currency !== 'string' ||
      !/^[a-zA-Z]{3}$/.test(given.currency)
    )
      return null;
    return {
      amountMinor: given.amountMinor,
      currency: given.currency.toLowerCase(),
    };
  } catch {
    return null;
  }
}

/**
 * Buildbase's rule for a sale in `currency`, in kit's shape: its fixed
 * part and minimum in that currency (none when it names none). Null when
 * the rule has a cap in that currency, which kit's rule can't hold: then
 * the example isn't shown rather than shown wrong.
 */
export function kitFeeRule(
  rule: BuildbaseFeeRule | null,
  currency: string
): FeeRule | null {
  const code = currency.toLowerCase();
  if (!rule) return { percentBps: 0, fixedMinor: 0, minimumMinor: 0 };
  const inCurrency = (amounts: BuildbaseFeeRule['fixed']) =>
    amounts?.find((one) => one.currency === code)?.amount ?? 0;
  if (rule.maximum?.some((one) => one.currency === code)) return null;
  return {
    percentBps: rule.percentBps,
    fixedMinor: inCurrency(rule.fixed),
    minimumMinor: inCurrency(rule.minimum),
    currency: code,
  };
}

/** The worked example: the split and the fee's percent, as words show it. */
export interface FeeExample {
  split: FeeSplit;
  /** The fee's percent as a number in words, such as "4" or "4.5". */
  percent: string;
}

/**
 * The example sale split, or null when any part is missing or doesn't
 * fit (another currency, a cap): no example is better than a wrong one.
 */
export function feeExample(
  sale: FeeExampleSale | null,
  rule: BuildbaseFeeRule | null | undefined,
  estimate: StripeFeeEstimate | null
): FeeExample | null {
  if (!sale || rule === undefined || !estimate) return null;
  const one = kitFeeRule(rule, sale.currency);
  if (!one) return null;
  try {
    // One rule for every selling type today (kit's FeeRules default).
    const forSale = feeRuleFor('', { default: one });
    return {
      split: feeSplit(sale.amountMinor, sale.currency, forSale, estimate),
      percent: new Intl.NumberFormat('en-US', {
        maximumFractionDigits: 2,
      }).format(feeShare(forSale) * 100),
    };
  } catch {
    return null;
  }
}
