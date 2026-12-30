/**
 * The most Levuche's fee takes from one page in a year, and how far into it
 * the page is. Buildbase holds the limit (Billing, Selling, Money) and works
 * each sale's fee out under it: `selling.feeYearlyLimit` and
 * `seller.feeYear` on the workspace's selling answer. No amount is ever
 * written here. An older Buildbase, or no limit set, sends neither, and
 * every screen then says nothing about a limit.
 */
import type { MinorAmount } from './fees.ts';

/** A page's year with the limit, in minor units of `currency`. */
export interface FeeYear {
  currency: string;
  limit: number;
  /** Levuche's fees kept so far this year. */
  paid: number;
  /** ISO dates; null before the first sale with a fee. */
  startsAt: string | null;
  endsAt: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isMinor = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const isCurrency = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z]{3}$/.test(value);

/** The yearly limit, or null when there's none or it doesn't read. */
export function readFeeLimit(value: unknown): MinorAmount | null {
  if (!isRecord(value) || !isCurrency(value.currency)) return null;
  if (!isMinor(value.amount) || value.amount === 0) return null;
  return { currency: value.currency.toLowerCase(), amount: value.amount };
}

const isoOrNull = (value: unknown) =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;

/** The page's year, or null when there's no limit or it doesn't read. */
export function readFeeYear(value: unknown): FeeYear | null {
  if (!isRecord(value) || !isMinor(value.paid)) return null;
  const limit = readFeeLimit({
    currency: value.currency,
    amount: value.limit,
  });
  if (!limit) return null;
  const startsAt = isoOrNull(value.startsAt);
  const endsAt = isoOrNull(value.endsAt);
  return {
    currency: limit.currency,
    limit: limit.amount,
    paid: Math.min(value.paid, limit.amount),
    // A year is both dates or neither.
    startsAt: endsAt ? startsAt : null,
    endsAt: startsAt ? endsAt : null,
  };
}

/** What the Store says: no sale yet, room left, or the limit reached. */
export type FeeYearState = 'not-started' | 'counting' | 'reached';

export function feeYearState(year: FeeYear): FeeYearState {
  if (!year.endsAt) return 'not-started';
  return year.paid >= year.limit ? 'reached' : 'counting';
}
