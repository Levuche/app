/*
 * What a publish would change for learners, lesson by lesson (docs/COURSES.md,
 * "Publishing"). Pure: the store reads the release that is live and the draft.
 */
import type { Availability, ItemRules, ReleaseItem } from './words.ts';

export const CHANGE_KINDS = [
  'new',
  'removed',
  /** What is in it: words, files, questions. */
  'inside',
  'title',
  'moved',
  /** When it opens. */
  'opens',
  /** Must be done or not, free or not, how it's done, its label. */
  'settings',
] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

export interface ItemChange {
  item: string;
  kind: ReleaseItem['kind'];
  title: string;
  what: ChangeKind[];
  /** The name it had. */
  was?: string;
}

/** The ones that had to move, and as few of them as say it all. */
function outOfLine(before: readonly string[], now: readonly string[]) {
  const places = now.map((id) => before.indexOf(id));
  // The longest run still in order stays; patience, n log n.
  const ends: number[] = [];
  const back: number[] = [];
  places.forEach((place, i) => {
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (places[ends[middle]] < place) low = middle + 1;
      else high = middle;
    }
    back[i] = low > 0 ? ends[low - 1] : -1;
    ends[low] = i;
  });
  const stays = new Set<string>();
  for (let i = ends.at(-1) ?? -1; i >= 0; i = back[i]) stays.add(now[i]);
  return now.filter((id) => !stays.has(id));
}

const same = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other);
const ruled = (rules: readonly Availability[]) =>
  rules.filter((one) => one.t !== 'now').map(sorted);
const settingsOf = (rules: ItemRules) =>
  sorted({ ...rules, availability: undefined });
/** Fields come in any order; what they say is the same. */
const sorted = (value: object) =>
  Object.entries(value)
    .filter(([, one]) => one !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));

/**
 * Every lesson and section that differs, in the draft's order, then what is
 * gone. `insideChanged`: its words or files aren't those that are live.
 */
export function releaseChanges(
  before: readonly ReleaseItem[],
  now: readonly ReleaseItem[],
  insideChanged: (item: ReleaseItem) => boolean
): ItemChange[] {
  const old = new Map(before.map((one) => [one.id, one]));
  const kept = new Set(now.map((one) => one.id));
  const moved = new Set<string>();
  const parents = new Set(now.map((one) => one.parent));
  for (const parent of parents) {
    const stayed = (one: ReleaseItem, there: ReadonlyMap<string, unknown>) =>
      one.parent === parent && there.has(one.id);
    const ids = now
      .filter((one) => stayed(one, old) && old.get(one.id)!.parent === parent)
      .map((one) => one.id);
    const here = new Set(ids);
    const were = before
      .filter((one) => one.parent === parent && here.has(one.id))
      .map((one) => one.id);
    for (const id of outOfLine(were, ids)) moved.add(id);
  }
  const changes = now.flatMap((one): ItemChange[] => {
    const { id, kind, title } = one;
    const was = old.get(id);
    if (!was) return [{ item: id, kind, title, what: ['new'] }];
    const what: ChangeKind[] = [
      ...(kind !== 'section' && insideChanged(one) ? ['inside' as const] : []),
      ...(title !== was.title ? ['title' as const] : []),
      ...(one.parent !== was.parent || moved.has(id) ? ['moved' as const] : []),
      ...(same(ruled(one.rules.availability), ruled(was.rules.availability))
        ? []
        : ['opens' as const]),
      ...(same(settingsOf(one.rules), settingsOf(was.rules))
        ? []
        : ['settings' as const]),
    ];
    return what.length
      ? [
          {
            item: id,
            kind,
            title,
            what,
            ...(title !== was.title ? { was: was.title } : {}),
          },
        ]
      : [];
  });
  return [
    ...changes,
    ...before
      .filter((one) => !kept.has(one.id))
      .map(({ id, kind, title }): ItemChange => ({
        item: id,
        kind,
        title,
        what: ['removed'],
      })),
  ];
}
