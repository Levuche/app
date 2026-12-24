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

/** Buildbase's own names (`AFFILIATE_PAYOUT_METHOD`). */
export type PaidBy = 'transfer' | 'manual' | 'paypal' | 'wise_export';
const PAID_BY: readonly string[] = [
  'transfer',
  'manual',
  'paypal',
  'wise_export',
];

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

/**
 * One program from Buildbase's public answer: null when it isn't open to
 * everyone; throws when it can't be read. `init` is how the caller fetches
 * (its timeout, and a Worker's cache rules).
 */
export async function readPublicProgram(
  { server, orgId }: { server: string; orgId: string },
  id: string,
  init: RequestInit
): Promise<PublicProgram | null> {
  const answer = await fetch(
    `${server}/api/v1/guest/${encodeURIComponent(orgId)}/affiliate-programs/${id}`,
    { headers: { accept: 'application/json' }, ...init }
  );
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`status ${answer.status}`);
  return publicProgramFrom(await answer.json(), id);
}

/** A fan's own row in one program, as their page to join shows it. */
export interface FanRow {
  /** Upper case, as Buildbase gave it. */
  code: string;
  status: 'pending' | 'active' | 'paused' | 'banned';
  /** By currency, in its smallest unit: held, ready to pay, and paid. */
  totals: { currency: string; held: number; ready: number; paid: number }[];
}

const FAN_STATUS: readonly string[] = ['pending', 'active', 'paused', 'banned'];

/**
 * The signed-in person's row for `programId` in Buildbase's list of theirs
 * (`GET /me/affiliates`), or null when they haven't joined it.
 */
export function fanRowFrom(answer: unknown, programId: string): FanRow | null {
  const docs =
    isRecord(answer) && Array.isArray(answer.docs) ? answer.docs : [];
  const row = docs.find(
    (one) => isRecord(one) && one.programId === programId
  ) as Record<string, unknown> | undefined;
  if (
    !row ||
    typeof row.code !== 'string' ||
    !/^[\w-]{3,32}$/.test(row.code) ||
    !FAN_STATUS.includes(row.status as string)
  )
    return null;
  return {
    code: row.code,
    status: row.status as FanRow['status'],
    totals: (Array.isArray(row.totals) ? row.totals : []).flatMap((one) =>
      isRecord(one) &&
      typeof one.currency === 'string' &&
      /^[a-z]{3}$/i.test(one.currency) &&
      whole(one.pending) &&
      whole(one.approved) &&
      whole(one.paid)
        ? [
            {
              currency: one.currency,
              held: one.pending,
              ready: one.approved,
              paid: one.paid,
            },
          ]
        : []
    ),
  };
}

/** What stopped someone joining, in words of ours (FAN_AFFILIATE_WORDS). */
export type JoinRefusal = 'own' | 'code' | 'taken' | 'closed' | 'failed';

/** Why Buildbase refused a join, from the SDK's error (`problems`). */
export function joinRefusalFrom(error: unknown): JoinRefusal {
  const { status, problems } = (error ?? {}) as Record<string, unknown>;
  if (status === 404) return 'closed';
  for (const one of Array.isArray(problems) ? problems : []) {
    if (!isRecord(one)) continue;
    if (one.code === 'affiliate_is_seller') return 'own';
    if (one.path === 'code')
      return one.code === 'invalid_code' ? 'code' : 'taken';
  }
  return 'failed';
}

/** Whether Buildbase's list of a person's invitations has one to answer here. */
export const invitedTo = (answer: unknown, programId: string): boolean =>
  isRecord(answer) &&
  Array.isArray(answer.docs) &&
  answer.docs.some(
    (one) =>
      isRecord(one) && one.programId === programId && one.status === 'pending'
  );
