/*
 * A list section's old "to a row" count (`columns`), retired in ui 0.19.0
 * for the layout settings every list section shares (itemLayout, perPhone,
 * perTablet, perComputer; #642). Saved pages still hold `columns`, so it is
 * turned into the same grid wherever saved settings are read: the draft
 * (db.ts), a published version when it's drawn (readyProps) and anything
 * an agent or a paste brings (savedProps).
 *
 * This is ui's `withItemLayout`, kept here without importing ui so db.ts
 * and its tests stay free of it; item-layout.test.ts checks the two give
 * the same answer for every section and count.
 */

/** Sections that had `columns`, with how many they showed on a phone. */
export const COLUMNS_TO_LAYOUT: Readonly<Record<string, number>> = {
  testimonials: 1,
  'image-grid': 3,
  'reel-grid': 3,
  'pack-grid': 2,
  'top-picks': 1,
};

/** The layout settings that draw an old `columns` the same. */
function fromColumns(columns: unknown, phone: number): Record<string, unknown> {
  if (typeof columns !== 'number' || !Number.isInteger(columns)) return {};
  if (columns <= 1) return { itemLayout: 'stack' };
  const n = Math.min(columns, 6);
  return {
    itemLayout: 'grid',
    perPhone: Math.min(phone, n, 3),
    perTablet: Math.min(n, 4),
    perComputer: n,
  };
}

/**
 * A saved section's settings with an old `columns` turned into the layout
 * settings and dropped. Settings already there win; other sections, and
 * sections without `columns`, come back as they were.
 */
export function withItemLayout(
  type: string,
  props: Record<string, unknown>
): Record<string, unknown> {
  const phone = Object.hasOwn(COLUMNS_TO_LAYOUT, type)
    ? COLUMNS_TO_LAYOUT[type]
    : undefined;
  if (phone === undefined || !('columns' in props)) return props;
  const { columns, ...rest } = props;
  if (rest.itemLayout !== undefined) return rest;
  return { ...fromColumns(columns, phone), ...rest };
}
