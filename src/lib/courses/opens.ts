/*
 * What a tier opens. Written in one place, course_offers.opens_json, and
 * read live from there: a lesson added to a tier opens for everyone who has
 * it, and one taken out stays with those who bought before (old buyers).
 * Pure, with relative imports: the sites Worker shares it.
 */
import type { OldBuyerItem, Opens, Outline, ReleaseItem } from './words.ts';

/** Something in an outline: all that is needed to find its place. */
export type Placed = Pick<ReleaseItem, 'id' | 'parent'>;

/** An outline that can be asked about one item. */
export interface Places<Item extends Placed = ReleaseItem> {
  items: readonly Item[];
  get(id: string): Item | undefined;
  /** The item, then each section around it. */
  line(id: string): Item[];
  /** What stands right in it; null for the top. */
  inside(id: string | null): Item[];
  /** Everything in a section, at any depth. */
  under(id: string): Item[];
}

export function placesOf<Item extends Placed>(
  items: readonly Item[]
): Places<Item> {
  const byId = new Map(items.map((item) => [item.id, item]));
  const children = new Map<string | null, Item[]>();
  for (const item of items)
    children.set(item.parent, [...(children.get(item.parent) ?? []), item]);
  const inside = (id: string | null) => children.get(id) ?? [];
  const under = (id: string): Item[] =>
    inside(id).flatMap((item) => [item, ...under(item.id)]);
  return {
    items,
    get: (id) => byId.get(id),
    inside,
    under,
    line(id) {
      const line: Item[] = [];
      let at = byId.get(id);
      // An outline with a circle in it can't be published; still, never loop.
      while (at && !line.includes(at)) {
        line.push(at);
        at = at.parent === null ? undefined : byId.get(at.parent);
      }
      return line;
    },
  };
}

/** The outline without its sections: what can be opened and done. */
export const stepsOf = (outline: Pick<Outline, 'items'>): ReleaseItem[] =>
  outline.items.filter((item) => item.kind !== 'section');

/** Whether a tier opens an item. A section stands for all inside it. */
export function tierOpens(
  opens: Opens,
  id: string,
  places: Places<Placed>
): boolean {
  const line = places.line(id);
  // Not in this outline: in no tier either.
  if (!line.length) return false;
  if (opens.t === 'all') return true;
  if (opens.t === 'none') return false;
  const named = line.some((item) => opens.items.includes(item.id));
  return opens.t === 'only' ? named : !named;
}

/** Whether someone keeps an item its tier no longer has. */
export function oldBuyerKeeps(
  kept: readonly OldBuyerItem[],
  id: string,
  boughtAt: string,
  places: Places<Placed>
): boolean {
  const line = places.line(id).map((item) => item.id);
  return kept.some(
    (one) => line.includes(one.item) && boughtAt < one.bought_before
  );
}

/** One way in, as far as it says what is open: a tier, and when it was bought. */
export interface Held {
  opens: Opens;
  oldBuyers: readonly OldBuyerItem[];
  /** course_access.starts_at: Buildbase's time of the purchase. */
  boughtAt: string;
}

/** Whether what someone holds has an item in it, whatever its dates say. */
export const holds = (held: Held, id: string, places: Places<Placed>) =>
  tierOpens(held.opens, id, places) ||
  oldBuyerKeeps(held.oldBuyers, id, held.boughtAt, places);

/** The lessons a tier opened in one outline and doesn't in the next. */
export function lostBy(
  before: { opens: Opens; places: Places<ReleaseItem> },
  after: { opens: Opens; places: Places<Placed> }
): string[] {
  return before.places.items
    .filter(
      (item) =>
        item.kind !== 'section' &&
        // Taken out of the whole course isn't taken out of a tier.
        after.places.get(item.id) !== undefined &&
        tierOpens(before.opens, item.id, before.places) &&
        !tierOpens(after.opens, item.id, after.places)
    )
    .map((item) => item.id);
}
