/*
 * Arranging a page's sections on the 10-column grid (#9), screen by screen.
 * Plain functions with no imports, so they run on the server (checking what
 * the editor saves), in the editor and in tests. The editor gives each
 * section's size limits from @levuche/ui's limitsFor; the page itself goes
 * through ui's fitLayout before it's drawn, so a saved arrangement can
 * never break it.
 *
 * Sections always rise as far as they can, so moving or resizing one never
 * leaves a hole: their order from the top decides where each one lands.
 * That's also how two go side by side: narrow one and move it next to the
 * other, and it rises beside it.
 */

/** A section's place on one screen, the shape @levuche/ui's GridItem has. */
export interface Place {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How small and large a section can be, in columns and rows. */
export interface Limits {
  minW: number;
  maxW: number;
  minH: number;
  maxH: number;
}

export const ARRANGE_SCREENS = ['phone', 'tablet', 'desktop'] as const;
export type ArrangeScreen = (typeof ARRANGE_SCREENS)[number];

export const isArrangeScreen = (value: unknown): value is ArrangeScreen =>
  (ARRANGE_SCREENS as readonly unknown[]).includes(value);

const COLUMNS = 10;
/** More rows than any page needs; a saved place below it is refused. */
const MAX_ROW = 2000;
/** The most rows one section can span. */
const MAX_SPAN = 200;

const whole = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value);

/**
 * A saved arrangement as sent to the server, checked: each item one of
 * `ids`, once, inside the 10 columns. Null when anything doesn't fit, so
 * nothing half-made is kept.
 */
export function readArrangement(
  value: unknown,
  ids: readonly string[]
): Place[] | null {
  if (!Array.isArray(value) || value.length > ids.length) return null;
  const known = new Set(ids);
  const seen = new Set<string>();
  const places: Place[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) return null;
    const { i, x, y, w, h } = item as Record<string, unknown>;
    if (typeof i !== 'string' || !known.has(i) || seen.has(i)) return null;
    if (![x, y, w, h].every(whole)) return null;
    const [cx, cy, cw, ch] = [x, y, w, h] as number[];
    if (cw < 1 || cx < 0 || cx + cw > COLUMNS) return null;
    if (ch < 1 || ch > MAX_SPAN || cy < 0 || cy > MAX_ROW) return null;
    seen.add(i);
    places.push({ i, x: cx, y: cy, w: cw, h: ch });
  }
  return places;
}

const overlaps = (a: Place, b: Place) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Lets every section rise as far as it can, in order from the top (`y`,
 * then `x`; a `y` between two rows, like 2.5, puts a section between the
 * ones on rows 2 and 3). Returns a new arrangement, with whole rows.
 */
export function settle(places: readonly Place[]): Place[] {
  const order = [...places].sort((a, b) => a.y - b.y || a.x - b.x);
  const placed: Place[] = [];
  for (const item of order) {
    const next = { ...item, y: 0 };
    let clash = placed.find((other) => overlaps(next, other));
    while (clash) {
      next.y = clash.y + clash.h;
      clash = placed.find((other) => overlaps(next, other));
    }
    placed.push(next);
  }
  return placed;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

/**
 * Puts section `id` at a new place (any of x, y, w and h), kept inside the
 * columns and its limits, then lets everything settle. `y` may fall between
 * rows to say which sections it goes between.
 */
export function placeSection(
  places: readonly Place[],
  id: string,
  to: Partial<Omit<Place, 'i'>>,
  limits: Limits
): Place[] {
  return settle(
    places.map((item) => {
      if (item.i !== id) return item;
      const w = clamp(
        Math.round(to.w ?? item.w),
        limits.minW,
        Math.min(limits.maxW, COLUMNS)
      );
      const h = clamp(Math.round(to.h ?? item.h), limits.minH, limits.maxH);
      const x = clamp(Math.round(to.x ?? item.x), 0, COLUMNS - w);
      return { i: id, x, y: Math.max(-1, to.y ?? item.y), w, h };
    })
  );
}

/**
 * Puts a section that was just added right below section `after`, lined up
 * with its left edge (#9, #12): what "add below" and Duplicate mean on a
 * screen the creator arranged. `place` gives its size; anything below moves
 * down to make room. With `after` not on this screen, it goes at the bottom.
 */
export function placeBelow(
  places: readonly Place[],
  place: Place,
  after: string
): Place[] {
  const others = places.filter((item) => item.i !== place.i);
  const above = others.find((item) => item.i === after);
  const w = clamp(place.w, 1, COLUMNS);
  const bottom = others.reduce(
    (most, item) => Math.max(most, item.y + item.h),
    0
  );
  const next = above
    ? { ...place, w, x: clamp(above.x, 0, COLUMNS - w), y: above.y + 0.5 }
    : { ...place, w, x: clamp(place.x, 0, COLUMNS - w), y: bottom };
  return settle([...others, next]);
}

/** The ways a key moves or resizes the chosen section. */
export type Nudge =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'wider'
  | 'narrower'
  | 'taller'
  | 'shorter';

/**
 * Moves or resizes section `id` one step: a column left or right, past the
 * section above or below it, or a column or row bigger or smaller. The same
 * arrangement back when it can't go that way.
 */
export function nudge(
  places: readonly Place[],
  id: string,
  how: Nudge,
  limits: Limits
): Place[] {
  const item = places.find((place) => place.i === id);
  if (!item) return [...places];
  const sharing = (other: Place) =>
    other.i !== id && other.x < item.x + item.w && item.x < other.x + other.w;
  switch (how) {
    case 'left':
      return placeSection(places, id, { x: item.x - 1 }, limits);
    case 'right':
      return placeSection(places, id, { x: item.x + 1 }, limits);
    case 'up': {
      // Just before the nearest section above that shares a column.
      const above = places
        .filter((other) => sharing(other) && other.y < item.y)
        .sort((a, b) => b.y - a.y)[0];
      return above
        ? placeSection(places, id, { y: above.y - 0.5 }, limits)
        : [...places];
    }
    case 'down': {
      const below = places
        .filter((other) => sharing(other) && other.y >= item.y + item.h)
        .sort((a, b) => a.y - b.y)[0];
      return below
        ? placeSection(places, id, { y: below.y + 0.5 }, limits)
        : [...places];
    }
    case 'wider':
      return placeSection(places, id, { w: item.w + 1 }, limits);
    case 'narrower':
      return placeSection(places, id, { w: item.w - 1 }, limits);
    case 'taller':
      return placeSection(places, id, { h: item.h + 1 }, limits);
    case 'shorter':
      return placeSection(places, id, { h: item.h - 1 }, limits);
  }
}

/** Whether two arrangements put every section in the same place. */
export function samePlaces(a: readonly Place[], b: readonly Place[]) {
  if (a.length !== b.length) return false;
  const at = new Map(b.map((item) => [item.i, item]));
  return a.every((item) => {
    const other = at.get(item.i);
    return (
      other !== undefined &&
      other.x === item.x &&
      other.y === item.y &&
      other.w === item.w &&
      other.h === item.h
    );
  });
}

/** Where a section is, in words, for screen readers. */
export function placeWords(name: string, place: Place) {
  return `${name}: column ${place.x + 1}, row ${place.y + 1}, ${place.w} ${
    place.w === 1 ? 'column' : 'columns'
  } wide, ${place.h} ${place.h === 1 ? 'row' : 'rows'} tall.`;
}

/** The sizes a section can be given with one press (#532). */
export const TILE_SIZES = ['small', 'wide', 'tall', 'large'] as const;
export type TileSize = (typeof TILE_SIZES)[number];

/**
 * The one-press sizes a section may take on a screen: columns and rows for
 * a small, wide, tall and large tile, keeping only those inside its limits.
 * A small tile is 2 columns on a computer and 5 on a phone or tablet, and 3
 * rows, which is a square once the page's rows are even; wide doubles the
 * columns, tall the rows, large both.
 */
export function tileSizes(
  screen: ArrangeScreen,
  limits: Limits
): { size: TileSize; w: number; h: number }[] {
  const unit = screen === 'desktop' ? 2 : 5;
  const all = [
    { size: 'small', w: unit, h: 3 },
    { size: 'wide', w: unit * 2, h: 3 },
    { size: 'tall', w: unit, h: 6 },
    { size: 'large', w: unit * 2, h: 6 },
  ] as const;
  return all.filter(
    ({ w, h }) =>
      w >= limits.minW &&
      w <= Math.min(limits.maxW, COLUMNS) &&
      h >= limits.minH &&
      h <= limits.maxH
  );
}
