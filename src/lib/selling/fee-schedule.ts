/**
 * Levuche's fee schedule (#250), which levuche.com/fees reads from
 * `/api/selling/fee-schedule` to draw its worked examples (website
 * `src/lib/fees.ts`, `FeeSchedule`). Its three parts:
 *
 * - the fee rule is Buildbase's one rule (Billing, Selling, Money), read
 *   with the org key in `BUILDBASE_API_TOKEN` from the org API
 *   (GET /api/marketplace/settings, marketplace.settings.list), whose role
 *   must be allowed to read `marketplace_settings` (an admin key, as the
 *   staff pause needs; docs/DEPLOY.md). Levuche's own fee is never written
 *   here;
 * - Stripe's estimate is `SCHEDULE_STRIPE_ESTIMATE` below, unless the
 *   deploy sets `STRIPE_FEE_ESTIMATE`;
 * - the prices the table shows are `SCHEDULE_EXAMPLES` below, unless the
 *   deploy sets `FEE_SCHEDULE_EXAMPLES`, JSON `{ currency, amountsMinor }`.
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
import {
  type BuildbaseFeeRule,
  type StripeFeeEstimate,
  readFeeRule,
} from './fees.ts';

/** The schedule as levuche.com/fees reads it (website `FeeSchedule`). */
export interface FeeSchedule {
  /** ISO 4217, upper case, such as `USD`. */
  currency: string;
  rule: { percentBps: number; fixedMinor: number; minimumMinor: number };
  stripeEstimate: { percentBps: number; fixedMinor: number };
  /** The prices the table shows, in minor units, in order. */
  examples: number[];
}

/** The prices from the deploy's `FEE_SCHEDULE_EXAMPLES`. */
export interface ScheduleExamples {
  currency: string;
  amountsMinor: number[];
}

/** The prices levuche.com/fees shows: $5, $10, $25, $50 and $100. */
export const SCHEDULE_EXAMPLES: ScheduleExamples = {
  currency: 'usd',
  amountsMinor: [500, 1000, 2500, 5000, 10000],
};

/**
 * Stripe's US card rate as levuche.com/fees estimates it: 2.9% + 30 cents
 * (stripe.com/pricing, read 15 Dec 2026). It varies by card and country, so
 * the page calls it an estimate.
 */
export const SCHEDULE_STRIPE_ESTIMATE: StripeFeeEstimate = {
  percentBps: 290,
  fixedMinor: 30,
  currency: 'usd',
};

/** The most prices the website's table takes. */
export const MAX_EXAMPLES = 12;

/** How long the fee rule lookup may take before the route gives up. */
const TIMEOUT_MS = 4000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `FEE_SCHEDULE_EXAMPLES`, read; null when it isn't set or doesn't read. */
export function readScheduleExamples(
  value: string | undefined
): ScheduleExamples | null {
  if (!value) return null;
  try {
    const given: unknown = JSON.parse(value);
    if (
      !isRecord(given) ||
      typeof given.currency !== 'string' ||
      !/^[a-zA-Z]{3}$/.test(given.currency) ||
      !Array.isArray(given.amountsMinor) ||
      given.amountsMinor.length === 0 ||
      given.amountsMinor.length > MAX_EXAMPLES ||
      !given.amountsMinor.every(
        (amount) => Number.isSafeInteger(amount) && (amount as number) > 0
      )
    )
      return null;
    return {
      currency: given.currency.toLowerCase(),
      amountsMinor: given.amountsMinor as number[],
    };
  } catch {
    return null;
  }
}

/**
 * The schedule from its three parts, or null when any is missing or doesn't
 * fit: `rule` undefined means it couldn't be read (null is Buildbase's "no
 * fee"), and Stripe's fixed part must be in the examples' currency.
 */
export function feeSchedule(
  rule: BuildbaseFeeRule | null | undefined,
  estimate: StripeFeeEstimate | null,
  examples: ScheduleExamples | null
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

/**
 * Buildbase's fee rule from the org API, null for "no fee", or undefined
 * when there's no key, Buildbase refuses (a key without admin rights gets
 * ADMIN_SCOPE_REQUIRED) or can't be reached. Never throws.
 */
export async function loadFeeRule(
  config: FeeRuleConfig | null,
  fetcher: typeof fetch = fetch
): Promise<BuildbaseFeeRule | null | undefined> {
  if (!config) return undefined;
  try {
    const response = await fetcher(
      `${config.serverUrl}/api/marketplace/settings`,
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
    const settings = isRecord(body) && isRecord(body.data) ? body.data : body;
    if (!isRecord(settings) || !('feeRule' in settings)) return undefined;
    return readFeeRule(settings.feeRule ?? null);
  } catch (error) {
    console.warn(
      'Fee rule unavailable:',
      error instanceof Error ? error.message : String(error)
    );
    return undefined;
  }
}
