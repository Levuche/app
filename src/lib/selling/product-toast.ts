/**
 * What a product's toast says after a change in its sheet (app#1040): the
 * change itself, not only "Saved". The form answers with the product as
 * it now is, so the change is read from its status before and after.
 */

export type ProductChange =
  'saved' | 'onSale' | 'linkOnly' | 'offSale' | 'archived' | 'review';

/** Buyers can pay for a product in these statuses. */
const SOLD = new Set(['published', 'unlisted']);

/**
 * The change a save, publish, unlist or archive made. `before` is the
 * status the sheet opened with (none for a new product), `after` the one
 * the form answered. The same status both times is a plain save.
 */
export function productChange(
  before: string | null | undefined,
  after: string | null | undefined
): ProductChange {
  if (!after || after === before) return 'saved';
  if (after === 'published') return 'onSale';
  if (after === 'unlisted') return 'linkOnly';
  if (after === 'archived') return 'archived';
  if (after === 'pending_review') return 'review';
  // Back to a draft from being sold: it left the shop. A new product's
  // first save as a draft is a plain save.
  if (after === 'draft' && before && SOLD.has(before)) return 'offSale';
  return 'saved';
}
