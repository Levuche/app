/*
 * When each lesson opens, for the creator (docs/COURSES.md, "The builder").
 * The answer comes from the same rules a learner's page asks (access.ts), for
 * a made-up learner of the whole course who buys and starts on one day and
 * has done nothing. So this screen can't promise what the lesson won't do.
 */
import { itemOpen, type Lookup, type Waits } from '../access.ts';
import { daysAfter, dayIn, momentOf } from '../clocks.ts';
import { type Places, placesOf } from '../opens.ts';
import type { Availability, ItemRules, ReleaseItem } from '../words.ts';

export type Scheduled = Pick<
  ReleaseItem,
  'id' | 'parent' | 'kind' | 'title'
> & {
  rules: ItemRules;
};

/** When one lesson opens for that learner. */
export type Opening =
  /** From the first minute, or free for anyone. */
  | { t: 'start'; free: boolean }
  /** By itself, so many days in; day 1 is the day they start. */
  | { t: 'day'; day: number; at: string }
  /** Once something else happened, and after `at` too when that's known. */
  | { t: 'waits'; for: Waits[]; at: string | null };

/** What every lesson of a course does, for somebody who starts on `day`. */
export function openings(
  items: readonly Scheduled[],
  { timezone, day }: { timezone: string; day: string }
): Map<string, Opening> {
  const places = placesOf(
    items.map((one): ReleaseItem => ({ ...one, version: null, seconds: null }))
  );
  const start = momentOf(day, timezone) ?? `${day}T00:00:00.000Z`;
  const look: Lookup = {
    places,
    held: [
      {
        opens: { t: 'all', items: [], schedule: 'follow' },
        oldBuyers: [],
        boughtAt: start,
      },
    ],
    exceptions: [],
    clocks: {
      bought: start,
      first_opened: start,
      // The open group has no first day until dated groups come.
      run_start: null,
      let_in: start,
    },
    done: new Map(),
    finished: false,
    timezone,
    now: start,
  };
  const first = Date.parse(`${dayIn(start, timezone) ?? day}T00:00:00Z`);
  return new Map(
    items
      .filter((one) => one.kind !== 'section')
      .map((one): [string, Opening] => {
        const state = itemOpen(one.id, look);
        if (state.open)
          return [one.id, { t: 'start', free: state.how === 'preview' }];
        if (state.why !== 'waits')
          return [one.id, { t: 'waits', for: [{ why: 'unknown' }], at: null }];
        if (state.at === null) {
          const later = state.for.flatMap((wait) =>
            wait.why === 'later' ? wait.at : []
          );
          return [
            one.id,
            { t: 'waits', for: state.for, at: later.sort().at(-1) ?? null },
          ];
        }
        const on = Date.parse(
          `${dayIn(state.at, timezone) ?? state.at.slice(0, 10)}T00:00:00Z`
        );
        return [
          one.id,
          {
            t: 'day',
            day: Math.round((on - first) / 86_400_000) + 1,
            at: state.at,
          },
        ];
      })
  );
}

/** One part of the schedule's screen: what opens together. */
export type Group = { items: string[] } & (
  { t: 'start' } | { t: 'day'; day: number; at: string } | { t: 'waits' }
);

/** The whole schedule by day, in the outline's order inside each. */
export function scheduleOf(
  items: readonly Scheduled[],
  how: { timezone: string; day: string }
): { groups: Group[]; opening: Map<string, Opening> } {
  const opening = openings(items, how);
  const start: string[] = [];
  const waits: string[] = [];
  const days = new Map<number, Extract<Group, { t: 'day' }>>();
  for (const [id, one] of opening) {
    if (one.t === 'start') start.push(id);
    else if (one.t === 'waits') waits.push(id);
    else {
      const group = days.get(one.day) ?? {
        t: 'day' as const,
        day: one.day,
        at: one.at,
        items: [],
      };
      group.items.push(id);
      days.set(one.day, group);
    }
  }
  return {
    opening,
    groups: [
      ...(start.length ? [{ t: 'start' as const, items: start }] : []),
      ...[...days.values()].sort((a, b) => a.day - b.day),
      ...(waits.length ? [{ t: 'waits' as const, items: waits }] : []),
    ],
  };
}

/** The rules that hold for something, its own first, with whose each is. */
export function rulesFor(
  id: string,
  places: Places<Scheduled & ReleaseItem> | Places<Scheduled>
): { rule: Availability; from: string }[] {
  const line = (places as Places<Scheduled>).line(id);
  return line.flatMap((one) =>
    one.rules.availability
      .filter((rule) => rule.t !== 'now')
      .map((rule) => ({ rule, from: one.id }))
  );
}

/** One plan for the whole course at once. */
export interface Plan {
  /** `all`: everything from the start. `order`: each after the one before. */
  t: 'all' | 'every' | 'order';
  /** `every`: the sections at the top, or each lesson. */
  what?: 'sections' | 'lessons';
  days?: number;
  clock?: 'bought' | 'first_opened';
  at?: string;
}

/** Rules about time, or about the lesson before: what a plan writes anew. */
const PLANNED: ReadonlySet<Availability['t']> = new Set([
  'now',
  'after_days',
  'on_date',
  'after_item',
]);

/**
 * The rules a plan gives, only of what changes. Its other rules (opened by
 * hand, passed first) stay, and a free lesson never waits.
 */
export function planned(
  items: readonly Scheduled[],
  plan: Plan
): Record<string, ItemRules> {
  const places = placesOf(items);
  const steps = items.filter((one) => one.kind !== 'section');
  const paced =
    plan.what === 'sections'
      ? items.filter((one) => one.parent === null)
      : steps;
  const turn = new Map(paced.map((one, i) => [one.id, i]));
  const free = (id: string) => places.line(id).some((one) => one.rules.preview);
  const rule = (one: Scheduled): Availability[] => {
    const at = turn.get(one.id);
    if (at === undefined || free(one.id)) return [];
    if (plan.t === 'order') {
      const before = paced
        .slice(0, at)
        .filter((earlier) => !free(earlier.id))
        .at(-1);
      return before ? [{ t: 'after_item', item: before.id }] : [];
    }
    if (plan.t !== 'every' || at === 0) return [];
    return [
      {
        t: 'after_days',
        days: at * (plan.days ?? 7),
        clock: plan.clock ?? 'first_opened',
        ...(plan.at ? { at: plan.at } : {}),
      },
    ];
  };
  const changes: Record<string, ItemRules> = {};
  for (const one of items) {
    if (one.rules.availability.some((mine) => mine.t === 'unknown')) continue;
    const next = [
      ...rule(one),
      ...one.rules.availability.filter((mine) => !PLANNED.has(mine.t)),
    ];
    if (JSON.stringify(next) !== JSON.stringify(one.rules.availability))
      changes[one.id] = { ...one.rules, availability: next };
  }
  return changes;
}

/** The day so many days after a start, for the screen's own example. */
export const dayAfter = (day: string, days: number, timezone: string) => {
  const start = momentOf(day, timezone);
  const at = start && daysAfter(start, days, timezone);
  return at ? (dayIn(at, timezone) ?? day) : day;
};
