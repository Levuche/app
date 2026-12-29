/**
 * Levuche's fee schedule (#250), which levuche.com/fees reads from
 * `/api/selling/fee-schedule` to draw its worked examples (website
 * `src/lib/fees.ts`, `FeeSchedule`). Its three parts:
 *
 * - the fee rule is Buildbase's one rule (Billing, Selling, Money), read
 *   with the org key in `BUILDBASE_API_TOKEN` from the server API
 *   (GET /api/v1/server/commerce/settings, server.commerce.settings.list),
 *   whose role must be allowed to read `marketplace_settings`
 *   (docs/DEPLOY.md). Levuche's own fee is never written here;
 * - Stripe's estimate is `SCHEDULE_STRIPE_ESTIMATE` below, unless the
 *   deploy sets `STRIPE_FEE_ESTIMATE`;
 * - the prices the table shows are `SCHEDULE_EXAMPLES` below.
 *
 * The two kept here rarely change (owner, 15 Dec 2026), so they live in
 * the code rather than in each deploy's settings.
 *
 * When any part is missing, refused or doesn't fit the website's shape (a
 * cap in that currency, Stripe's fixed part in another currency), there is
 * no schedule and the page says the examples can't be shown: a fee shown
 * wrong is worse than none.
 */
import { buildbase } from '../buildbase-config.ts';
import { kitFeeRule } from './fee-example.ts';
import { readFeeLimit } from './fee-year.ts';
import {
  type BuildbaseFeeRule,
  type MinorAmount,
  type StripeFeeEstimate,
  readFeeRule,
  STRIPE_ESTIMATE_DEFAULT,
} from './fees.ts';

/** The schedule as levuche.com/fees reads it (website `FeeSchedule`). */
export interface FeeSchedule {
  /** ISO 4217, upper case, such as `USD`. */
  currency: string;
  rule: { percentBps: number; fixedMinor: number; minimumMinor: number };
  stripeEstimate: { percentBps: number; fixedMinor: number };
  /** The prices the table shows, in minor units, in order. */
  examples: number[];
  /**
   * The most the fee takes from one page in a year (fee-year.ts), in minor
   * units; left out when there's no limit in this currency.
   */
  yearlyLimitMinor?: number;
}

/** The prices the table shows, in minor units of one currency. */
export interface ScheduleExamples {
  currency: string;
  amountsMinor: number[];
}

/** The prices levuche.com/fees shows: $5, $10, $25, $50 and $100. */
export const SCHEDULE_EXAMPLES: ScheduleExamples = {
  currency: 'usd',
  amountsMinor: [500, 1000, 2500, 5000, 10000],
};

/** Stripe's estimate levuche.com/fees uses: the app's one default. */
export const SCHEDULE_STRIPE_ESTIMATE: StripeFeeEstimate =
  STRIPE_ESTIMATE_DEFAULT;

/** How long the fee rule lookup may take before the route gives up. */
const TIMEOUT_MS = 4000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The schedule from its three parts, or null when any is missing or doesn't
 * fit: `rule` undefined means it couldn't be read (null is Buildbase's "no
 * fee"), and Stripe's fixed part must be in the examples' currency.
 */
export function feeSchedule(
  rule: BuildbaseFeeRule | null | undefined,
  estimate: StripeFeeEstimate | null,
  examples: ScheduleExamples | null,
  limit: MinorAmount | null = null
): FeeSchedule | null {
  if (rule === undefined || !estimate || !examples) return null;
  const currency = examples.currency;
  if (estimate.fixedMinor > 0 && estimate.currency !== currency) return null;
  const one = kitFeeRule(rule, currency);
  if (!one) return null;
  return {
    currency: currency.toUpperCase(),
    rule: {
      percentBps: one.percentBps,
      fixedMinor: one.fixedMinor ?? 0,
      minimumMinor: one.minimumMinor ?? 0,
    },
    stripeEstimate: {
      percentBps: estimate.percentBps,
      fixedMinor: estimate.fixedMinor,
    },
    examples: [...examples.amountsMinor],
    ...(limit?.currency === currency ? { yearlyLimitMinor: limit.amount } : {}),
  };
}

export interface FeeRuleConfig {
  serverUrl: string;
  /** `<orgId>:<secret>`. */
  token: string;
}

/** The org key and server, or null when no key is set here. */
export function feeRuleConfig(
  env: Record<string, string | undefined> = process.env,
  serverUrl = buildbase.serverUrl
): FeeRuleConfig | null {
  const token = env.BUILDBASE_API_TOKEN?.trim();
  if (!token || !token.includes(':')) return null;
  return { serverUrl: serverUrl.replace(/\/+$/, ''), token };
}

/** The fee as Buildbase holds it: its rule and the yearly limit on it. */
export interface FeeSettings {
  rule: BuildbaseFeeRule | null;
  limit: MinorAmount | null;
}

/**
 * Buildbase's fee rule (null for "no fee") and yearly limit from the server
 * API, or undefined when there's no key, Buildbase refuses (a key whose role
 * can't read `marketplace_settings`) or can't be reached. Never throws.
 */
export async function loadFeeSettings(
  config: FeeRuleConfig | null,
  fetcher: typeof fetch = fetch
): Promise<FeeSettings | undefined> {
  if (!config) return undefined;
  try {
    const response = await fetcher(
      `${config.serverUrl}/api/v1/server/commerce/settings`,
      {
        headers: {
          Authorization: `Bearer ${config.token}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    if (!response.ok) {
      console.warn(
        `Fee rule unavailable: Buildbase answered ${response.status}`
      );
      return undefined;
    }
    const body: unknown = await response.json();
    if (!isRecord(body) || !('feeRule' in body)) return undefined;
    return {
      rule: readFeeRule(body.feeRule ?? null),
      limit: readFeeLimit(body.feeYearlyLimit),
    };
  } catch (error) {
    console.warn(
      'Fee rule unavailable:',
      error instanceof Error ? error.message : String(error)
    );
    return undefined;
  }
}
