/*
 * Whether a section is linked to a real product: the one check for "does
 * this section sell", for every section, now and later (B4 of the reference
 * page rebuild test).
 *
 * A section can sell when ui gives it a product setting (`type: 'product'`,
 * such as `sell`), at the top of its settings or inside a list item or a
 * group (each product of a grid, each plan of a pricing table). It sells
 * only once one of those names a product. A booking or membership card
 * with a typed price and a link to another site is a card like any other:
 * it takes no payment here, so it doesn't make the page a shop. A section
 * ui adds later with a product setting (prices on a link card, a
 * collection of products) is covered with no change here.
 *
 * Plain data and functions with no imports, so the editor, the Publish
 * screen, the agent tools and the tests share them. Whether a saved ref
 * names something the page can sell is the caller's to say (`sellsProduct`
 * in src/lib/blocks.ts checks it with ui's `cleanSellRef`).
 */

/** A setting as this check reads it: ui's SettingField fits. */
export interface ProductField {
  name: string;
  type: string;
  /** A list item's or a group's own settings. */
  fields?: readonly ProductField[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether any setting, at any depth, takes a product. */
export function hasProductSetting(fields: readonly ProductField[]): boolean {
  return fields.some(
    (field) =>
      field.type === 'product' ||
      Boolean(field.fields && hasProductSetting(field.fields))
  );
}

/**
 * Every product ref a section's settings hold, at any depth, as saved and
 * unchecked: a list's items each give theirs, a group gives its own.
 * Settings that aren't there, or are null, give none.
 */
export function productRefs(
  fields: readonly ProductField[],
  props: unknown
): unknown[] {
  if (!isRecord(props)) return [];
  return fields.flatMap((field) => {
    const own = props[field.name];
    if (own === undefined || own === null) return [];
    if (field.type === 'product') return [own];
    if (!field.fields) return [];
    if (field.type === 'list')
      return Array.isArray(own)
        ? own.flatMap((item) => productRefs(field.fields ?? [], item))
        : [];
    return productRefs(field.fields, own);
  });
}

/**
 * Whether a section is linked to a real product: one of its product
 * settings holds a ref that `isProduct` accepts.
 */
export const linksToProduct = (
  fields: readonly ProductField[],
  props: unknown,
  isProduct: (ref: unknown) => boolean
) => productRefs(fields, props).some(isProduct);
