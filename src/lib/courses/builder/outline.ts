/*
 * The outline as the builder moves it about (docs/COURSES.md, "The
 * builder"): where something may go, what the list looks like after, and how
 * to undo it. Pure, so a drag, a key and the "Move to" list ask the same
 * rules, and the screen can show the answer before the server has it.
 *
 * Items are always in reading order: a section, then all in it.
 */
import { type Placed, placesOf } from '../opens.ts';
import { LEVELS_MAX } from '../publish-rules.ts';

export interface Item extends Placed {
  kind: string;
}
/** Where something stands: in a section or null, right after a brother. */
export interface Place {
  parent: string | null;
  /** Null: the first. */
  after: string | null;
}

/** How many levels something takes: 1, or more for a section with some in it. */
function deepOf(items: readonly Item[], id: string): number {
  const places = placesOf(items);
  const top = places.line(id).length;
  return Math.max(
    1,
    ...places.under(id).map((one) => places.line(one.id).length - top + 1)
  );
}

/** Where it stands now, to put it back there. */
export function placeOf(items: readonly Item[], id: string): Place | null {
  const mine = items.find((one) => one.id === id);
  if (!mine) return null;
  const row = items.filter((one) => one.parent === mine.parent);
  const at = row.findIndex((one) => one.id === id);
  return { parent: mine.parent, after: row[at - 1]?.id ?? null };
}

/** Whether something may go there, and that it isn't there already. */
export function mayGo(items: readonly Item[], id: string, to: Place): boolean {
  const now = placeOf(items, id);
  if (!now || to.after === id) return false;
  if (now.parent === to.parent && now.after === to.after) return false;
  const places = placesOf(items);
  if (to.after !== null && places.get(to.after)?.parent !== to.parent)
    return false;
  if (to.parent === null) return true;
  if (places.get(to.parent)?.kind !== 'section') return false;
  const around = places.line(to.parent);
  return (
    !around.some((one) => one.id === id) &&
    around.length + deepOf(items, id) <= LEVELS_MAX
  );
}

/** Where the four keys take it; null when there's nowhere to go. */
export function movesOf(
  items: readonly Item[],
  id: string
): Record<'up' | 'down' | 'in' | 'out', Place | null> {
  const places = placesOf(items);
  const mine = places.get(id);
  const none = { up: null, down: null, in: null, out: null };
  if (!mine) return none;
  const row = places.inside(mine.parent);
  const at = row.findIndex((one) => one.id === id);
  const before = row[at - 1];
  const next = row[at + 1];
  const around = mine.parent === null ? undefined : places.get(mine.parent);
  const last = (section: string) => places.inside(section).at(-1)?.id ?? null;
  const out: Place | null = around
    ? { parent: around.parent, after: around.id }
    : null;
  const allowed = (to: Place | null) =>
    to && mayGo(items, id, to) ? to : null;
  return {
    up: allowed(
      before
        ? { parent: mine.parent, after: row[at - 2]?.id ?? null }
        : around
          ? { parent: around.parent, after: placeOf(items, around.id)!.after }
          : null
    ),
    down: allowed(next ? { parent: mine.parent, after: next.id } : out),
    // Into the section above it, else the one below.
    in:
      allowed(
        before?.kind === 'section'
          ? { parent: before.id, after: last(before.id) }
          : null
      ) ??
      allowed(
        next?.kind === 'section' ? { parent: next.id, after: null } : null
      ),
    out: allowed(out),
  };
}

/** The list once it's there, with all in it. */
export function moved<One extends Item>(
  items: readonly One[],
  id: string,
  to: Place
): One[] {
  const places = placesOf(items);
  const mine = places.get(id);
  if (!mine) return [...items];
  const taken = new Set([id, ...places.under(id).map((one) => one.id)]);
  const all = [{ ...mine, parent: to.parent }, ...places.under(id)];
  return insert(
    items.filter((one) => !taken.has(one.id)),
    all,
    to
  );
}

/** The list with some more in one place, themselves in reading order. */
export function insert<One extends Item>(
  items: readonly One[],
  more: readonly One[],
  to: Place
): One[] {
  const places = placesOf(items);
  // Right after its brother and all in it, or first in its section.
  const before = to.after ?? to.parent;
  let at = 0;
  if (before !== null) {
    const index = items.findIndex((one) => one.id === before);
    if (index < 0) return [...items, ...more];
    at = index + 1 + (to.after === null ? 0 : places.under(to.after).length);
  }
  return [...items.slice(0, at), ...more, ...items.slice(at)];
}

/** The list without one and all in it. */
export function without<One extends Item>(
  items: readonly One[],
  id: string
): One[] {
  const gone = new Set([
    id,
    ...placesOf(items)
      .under(id)
      .map((one) => one.id),
  ]);
  return items.filter((one) => !gone.has(one.id));
}

/** Where a new one goes for the row that was chosen: after it, or in it. */
export function besides(
  items: readonly Item[],
  id: string | null,
  kind: string
): Place {
  const places = placesOf(items);
  const last = (parent: string | null) => ({
    parent,
    after: places.inside(parent).at(-1)?.id ?? null,
  });
  const mine = id === null ? undefined : places.get(id);
  if (!mine) return last(null);
  // A lesson goes into the section; a section beside it.
  if (mine.kind === 'section' && kind !== 'section') return last(mine.id);
  return { parent: mine.parent, after: mine.id };
}

/** A row dropped over another: before it, after it, or into a section. */
export type Drop = 'before' | 'after' | 'inside';

export function dropPlace(
  items: readonly Item[],
  id: string,
  over: string,
  where: Drop
): Place | null {
  const places = placesOf(items);
  const target = places.get(over);
  if (!target || over === id) return null;
  let to: Place;
  if (where === 'inside') {
    const inside = places.inside(over).filter((one) => one.id !== id);
    to = { parent: over, after: inside.at(-1)?.id ?? null };
  } else if (where === 'after') to = { parent: target.parent, after: over };
  else {
    const row = places.inside(target.parent).filter((one) => one.id !== id);
    const at = row.findIndex((one) => one.id === over);
    to = { parent: target.parent, after: row[at - 1]?.id ?? null };
  }
  return mayGo(items, id, to) ? to : null;
}

/** Which part of a row the pointer is over: a section has a middle. */
export function dropAt(kind: string, y: number, height: number): Drop {
  const part = height > 0 ? y / height : 0;
  if (kind === 'section')
    return part < 0.25 ? 'before' : part > 0.75 ? 'after' : 'inside';
  return part < 0.5 ? 'before' : 'after';
}

/** Whether two lists hold the same things in the same places. */
export const sameShape = (
  one: readonly Item[],
  other: readonly Item[]
): boolean =>
  one.length === other.length &&
  one.every(
    (item, i) => item.id === other[i].id && item.parent === other[i].parent
  );

/** One line of the list as it's drawn. */
export interface Row<One extends Item> {
  item: One;
  /** 1 for the top. */
  level: number;
  /** Lessons, quizzes and assignments inside a section, at any depth. */
  steps: number;
  open: boolean;
}

/** The lines to draw: nothing inside a section that's folded. */
export function rowsOf<One extends Item>(
  items: readonly One[],
  folded: ReadonlySet<string>
): Row<One>[] {
  const levels = new Map<string, number>();
  const hidden = new Set<string>();
  const steps = new Map<string, number>();
  const byId = new Map(items.map((one) => [one.id, one]));
  for (const item of items) {
    if (item.kind === 'section') continue;
    // At most a few levels, and never round in a circle.
    let at = item.parent;
    for (let n = 0; at !== null && n < 10; n++) {
      steps.set(at, (steps.get(at) ?? 0) + 1);
      at = byId.get(at)?.parent ?? null;
    }
  }
  return items.flatMap((item): Row<One>[] => {
    const level =
      1 + (item.parent === null ? 0 : (levels.get(item.parent) ?? 0));
    levels.set(item.id, level);
    if (
      item.parent !== null &&
      (hidden.has(item.parent) || folded.has(item.parent))
    ) {
      hidden.add(item.id);
      return [];
    }
    return [
      {
        item,
        level,
        steps: steps.get(item.id) ?? 0,
        open: !folded.has(item.id),
      },
    ];
  });
}

/** Sections something may go into by name, with the names around each. */
export function sectionsFor<One extends Item & { title: string }>(
  items: readonly One[],
  id: string
): { to: Place; names: string[] }[] {
  const places = placesOf(items);
  const last = (parent: string | null) => ({
    parent,
    after:
      places
        .inside(parent)
        .filter((one) => one.id !== id)
        .at(-1)?.id ?? null,
  });
  return [
    { to: last(null), names: [] as string[] },
    ...items
      .filter((one) => one.kind === 'section')
      .map((one) => ({
        to: last(one.id),
        names: places
          .line(one.id)
          .map((up) => up.title)
          .reverse(),
      })),
  ].filter((one) => mayGo(items, id, one.to));
}
