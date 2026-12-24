/*
 * What a page's owner may choose for their own affiliate program (app#1022)
 * and the fans in it, as Selling > Affiliates shows them. Plain functions,
 * so node's test runner loads them; the screen is
 * selling/affiliates/owner-affiliates.tsx.
 *
 * Buildbase checks every save against the limits set for this app
 * (`affiliates.sellerLimits`). LIMITS says the same ones before a save, so
 * the form never offers what would be refused: change both together. That
 * is why there's no fixed amount (refused while a highest percent is set),
 * no choice of how fans are paid (Levuche pays them, so every program offers
 * each way Levuche does), and no click window (a fan's code lasts one visit,
 * docs/SITES.md).
 */
import { formatPrice } from '../billing.ts';
import { isProgramId } from './owner-affiliates.ts';

export const LIMITS = {
  minPercentBps: 100,
  maxPercentBps: 5000,
  /** The days a share may be held. */
  holdDays: [30, 45, 60, 90, 120],
  maxWindowDays: 90,
  /** How Levuche pays fans; the first is a new program's default. */
  payoutMethods: ['transfer', 'paypal'],
  /** Buildbase's own: programs one page may have, and its text lengths. */
  programs: 3,
  name: 100,
  description: 500,
} as const;

export type JoinMode = 'open' | 'approval' | 'invite';

/** The form, as typed. */
export interface ProgramDraft {
  name: string;
  description: string;
  percent: string;
  holdDays: number;
  join: JoinMode;
}

export const NEW_PROGRAM: ProgramDraft = {
  name: '',
  description: '',
  percent: '20',
  holdDays: 30,
  join: 'open',
};

export type ProgramField = 'name' | 'percent' | 'holdDays' | 'join';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** "12.5" as 1250 basis points; null when it isn't a plain percent. */
export function percentBpsOf(typed: string): number | null {
  const text = typed.trim().replace(/\s*%$/, '').replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

/** What the form needs of a program it changes. */
export interface EditableProgram {
  name: string;
  description: string | null;
  kind: string;
  percentBps: number | null;
  holdDays: number;
  windowDays: number;
  join: JoinMode;
  payoutMethods?: readonly string[];
}

export const draftOfProgram = (program: EditableProgram): ProgramDraft => ({
  name: program.name,
  description: program.description ?? '',
  percent:
    program.kind === 'percent' && program.percentBps
      ? String(program.percentBps / 100)
      : '',
  holdDays: program.holdDays,
  join: program.join,
});

/** The days to offer, with the program's own when it's another number. */
export const holdChoices = (current: number): number[] =>
  [...new Set<number>([...LIMITS.holdDays, current])]
    .filter((days) => days >= LIMITS.holdDays[0])
    .sort((a, b) => a - b);

/** The fields that need a change before a save. */
export function draftProblems(draft: ProgramDraft): ProgramField[] {
  const problems: ProgramField[] = [];
  if (!draft.name.trim()) problems.push('name');
  const bps = percentBpsOf(draft.percent);
  if (bps === null || bps < LIMITS.minPercentBps || bps > LIMITS.maxPercentBps)
    problems.push('percent');
  if (draft.holdDays < LIMITS.holdDays[0]) problems.push('holdDays');
  return problems;
}

type PayoutMethod = (typeof LIMITS.payoutMethods)[number];

/**
 * Every way Levuche pays fans, the program's own first, so a save never
 * takes one away from fans who already chose it.
 */
export const payoutMethodsOf = (
  now: readonly string[] = []
): PayoutMethod[] => {
  const place = (one: string) =>
    now.includes(one) ? now.indexOf(one) : now.length;
  return [...LIMITS.payoutMethods].sort((a, b) => place(a) - place(b));
};

/**
 * What a save sends. Every field Buildbase limits goes along, so a program
 * made before the limits is brought inside them instead of refused for a
 * field the form doesn't show.
 */
export function programInput(draft: ProgramDraft, now?: EditableProgram) {
  return {
    name: draft.name.trim().slice(0, LIMITS.name),
    description: draft.description.trim().slice(0, LIMITS.description) || null,
    kind: 'percent' as const,
    percentBps: percentBpsOf(draft.percent) ?? 0,
    holdDays: draft.holdDays,
    windowDays: Math.min(now?.windowDays ?? 30, LIMITS.maxWindowDays),
    join: draft.join,
    payoutMethods: payoutMethodsOf(now?.payoutMethods),
  };
}

/** The form's fields Buildbase refused, from its answer's paths. */
export function refusedFields(
  problems: readonly { path: string }[]
): ProgramField[] {
  const FIELD: Record<string, ProgramField> = {
    name: 'name',
    percentBps: 'percent',
    holdDays: 'holdDays',
    join: 'join',
  };
  return [...new Set(problems.flatMap(({ path }) => FIELD[path] ?? []))];
}

/** What a fan gets from a sale of `amount`: whole minor units, down. */
export const shareOf = (amount: number, percentBps: number) =>
  Math.floor((amount * percentBps) / 10_000);

/** Said in the browser once a fan was answered, so the menu counts again. */
export const FANS_CHANGED = 'levuche:affiliate-fans';

export type FanStatus = 'active' | 'pending' | 'paused' | 'banned';
/** The order the filters show in: who waits for the owner first. */
export const FAN_STATES: readonly FanStatus[] = [
  'pending',
  'active',
  'paused',
  'banned',
];

/** What the owner may do with a fan in each state. */
export const FAN_MOVES = {
  pending: ['approve', 'ban'],
  active: ['pause', 'ban'],
  paused: ['resume', 'ban'],
  banned: [],
} as const satisfies Record<FanStatus, readonly string[]>;
export type FanMove = 'approve' | 'pause' | 'resume' | 'ban';

export interface MoneyTotals {
  currency: string;
  /** Held in case of a refund. */
  held: number;
  ready: number;
  paid: number;
}

/** A fan in one of the page's programs, as the table shows them. */
export interface FanInTable {
  id: string;
  programId: string;
  program: string;
  name: string;
  email: string;
  code: string;
  status: FanStatus;
  joinedAt: string;
  totals: MoneyTotals[];
}

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';
const amount = (value: unknown) =>
  Number.isSafeInteger(value) ? (value as number) : 0;

function totalsFrom(value: unknown): MoneyTotals[] {
  return (Array.isArray(value) ? value : []).flatMap((row): MoneyTotals[] =>
    isRecord(row) && text(row.currency)
      ? [
          {
            currency: text(row.currency).toLowerCase(),
            held: amount(row.pending),
            ready: amount(row.approved),
            paid: amount(row.paid),
          },
        ]
      : []
  );
}

/**
 * The fans in Buildbase's rows, those waiting for the owner first, then
 * newest. Rows it can't read are left out.
 */
export function fansFrom(
  rows: readonly { affiliate: unknown; programName: string }[]
): FanInTable[] {
  return rows
    .flatMap(({ affiliate, programName }): FanInTable[] => {
      if (
        !isRecord(affiliate) ||
        !text(affiliate._id) ||
        !isProgramId(affiliate.programId) ||
        !FAN_STATES.includes(affiliate.status as FanStatus)
      )
        return [];
      const user = isRecord(affiliate.user) ? affiliate.user : {};
      return [
        {
          id: text(affiliate._id),
          programId: affiliate.programId,
          program: programName,
          name: text(user.name),
          email: text(user.email),
          code: text(affiliate.code),
          status: affiliate.status as FanStatus,
          joinedAt: text(affiliate.joinedAt),
          totals: totalsFrom(affiliate.totals),
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.status === 'pending') - Number(a.status === 'pending') ||
        b.joinedAt.localeCompare(a.joinedAt)
    );
}

/** Every fan's totals added up, one row for each currency. */
export function totalsOf(fans: readonly FanInTable[]): MoneyTotals[] {
  const sums = new Map<string, MoneyTotals>();
  for (const one of fans.flatMap((fan) => fan.totals)) {
    const sum = sums.get(one.currency) ?? {
      currency: one.currency,
      held: 0,
      ready: 0,
      paid: 0,
    };
    sum.held += one.held;
    sum.ready += one.ready;
    sum.paid += one.paid;
    sums.set(one.currency, sum);
  }
  return [...sums.values()].sort((a, b) =>
    a.currency.localeCompare(b.currency)
  );
}

/** "$4.00 and €2.50"; empty when it's nothing. */
export const moneyWords = (
  totals: readonly MoneyTotals[],
  of: (one: MoneyTotals) => number
): string =>
  totals
    .filter((one) => of(one) !== 0)
    .map((one) => formatPrice({ amount: of(one), currency: one.currency }))
    .join(' + ');

export const earnedOf = (one: MoneyTotals) => one.held + one.ready + one.paid;
