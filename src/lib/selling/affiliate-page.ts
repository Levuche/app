/*
 * A page owner's affiliate program on their own page (app#1018): anyone
 * reads what it pays at `/affiliates` on the creator's address, and the
 * terms at `/affiliates/terms`, before they sign in to join. The program
 * comes from Buildbase's public answer, which gives an open program's terms
 * and nobody's details. Plain functions, so node's test runner loads them;
 * the sites Worker's reads are in sites/src/affiliate-page.ts.
 */
import { formatPrice } from '../billing.ts';
import { fanTermsVersions } from './affiliate-terms.ts';
import { versionInEffect } from './current.ts';
import { isProgramId } from './owner-affiliates.ts';

/** The program's page and its terms, as paths on the creator's address. */
export const PROGRAM_PATH = 'affiliates';
export const PROGRAM_TERMS_PATH = `${PROGRAM_PATH}/terms`;

/**
 * Whether programs show on creators' pages on this deploy: `terms` with the
 * fans' terms published and in effect, `skipped` on a dev deploy that skips
 * agreements, and null otherwise, as nobody could join. Fails closed, a bad
 * list of versions included. SELLING_SKIP_AGREEMENTS counts only beside a
 * Buildbase environment, which production never has.
 */
export function programPageOpen(
  env: Readonly<Record<string, unknown>>,
  now: Date = new Date()
): 'terms' | 'skipped' | null {
  if (env.SELLING !== 'on' || env.OWNER_AFFILIATES !== 'on') return null;
  try {
    const list = env.FAN_TERMS_VERSIONS;
    const versions = fanTermsVersions({
      FAN_TERMS_VERSIONS: typeof list === 'string' ? list : undefined,
    });
    if (versionInEffect(versions, now)) return 'terms';
  } catch {
    return null;
  }
  const environment = env.BUILDBASE_ENVIRONMENT;
  return env.SELLING_SKIP_AGREEMENTS === 'on' &&
    typeof environment === 'string' &&
    environment.trim() !== ''
    ? 'skipped'
    : null;
}

export type PaidBy = 'transfer' | 'manual' | 'paypal' | 'wise';
const PAID_BY: readonly string[] = ['transfer', 'manual', 'paypal', 'wise'];

/** An open program, as the page tells anyone. */
export interface PublicProgram {
  id: string;
  name: string;
  description: string | null;
  /** What one sale pays: "20% of each sale", "$5.00 for each one sold". */
  pays: string;
  /** Later sales may pay more (its tiers). */
  rises: boolean;
  holdDays: number;
  /** The owner says yes to each person before they earn. */
  approval: boolean;
  paidBy: PaidBy[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

const whole = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

function paysWords(row: Record<string, unknown>): string | null {
  if (row.kind === 'percent')
    return whole(row.percentBps) && row.percentBps > 0
      ? `${row.percentBps / 100}% of each sale`
      : null;
  if (
    row.kind !== 'fixed' ||
    !whole(row.fixedAmount) ||
    row.fixedAmount === 0 ||
    typeof row.currency !== 'string' ||
    !/^[a-z]{3}$/i.test(row.currency)
  )
    return null;
  const each = formatPrice({ amount: row.fixedAmount, currency: row.currency });
  return `${each} for each one sold`;
}

/**
 * The program in Buildbase's answer for `id`, or null when it isn't open to
 * everyone: paused, only for people the owner invites, another seller's or
 * Levuche's own, or an answer this page can't read, so it never promises
 * what the program doesn't say.
 */
export function publicProgramFrom(
  answer: unknown,
  id: string
): PublicProgram | null {
  const row =
    isRecord(answer) && 'success' in answer && 'data' in answer
      ? answer.data
      : answer;
  if (
    !isRecord(row) ||
    !isProgramId(row._id) ||
    row._id !== id ||
    row.active !== true ||
    !isRecord(row.owner) ||
    row.owner.type !== 'seller' ||
    (row.join !== 'open' && row.join !== 'approval') ||
    !whole(row.holdDays)
  )
    return null;
  const pays = paysWords(row);
  if (!pays) return null;
  return {
    id: row._id,
    name: text(row.name) ?? '',
    description: text(row.description),
    pays,
    rises: Array.isArray(row.tiers) && row.tiers.length > 0,
    holdDays: row.holdDays,
    approval: row.join === 'approval',
    paidBy: Array.isArray(row.payoutMethods)
      ? row.payoutMethods.filter((one): one is PaidBy => PAID_BY.includes(one))
      : [],
  };
}
