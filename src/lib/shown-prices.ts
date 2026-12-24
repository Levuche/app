/*
 * Whether a section shows a price of the creator's own that Levuche doesn't
 * sell (#664): one typed on a link card, a booking or membership card, a
 * media kit's rates and so on, for the reminder on Publish to add a Refund
 * policy and a Legal notice. A section with a Levuche product isn't
 * counted: selling asks for its policies itself (src/lib/selling/gates.ts).
 */

/** Sections whose prices are other sellers': picks the creator recommends. */
const OTHERS_PRICES: ReadonlySet<string> = new Set(['top-picks']);

/** An amount above zero: "Free" and "$0" ask nothing of anyone. */
const isAmount = (value: unknown) =>
  typeof value === 'string' && /[1-9\u0967-\u096f]/.test(value);

/** A `price` setting: its words, or a group with them in `value`. */
const isPrice = (value: unknown) =>
  isAmount(value) ||
  (typeof value === 'object' &&
    value !== null &&
    isAmount((value as { value?: unknown }).value));

/** Whether any `price` inside `value`, however deep, is an amount. */
function hasPrice(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasPrice);
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value).some(
    ([name, inner]) => (name === 'price' && isPrice(inner)) || hasPrice(inner)
  );
}

export const showsOwnPrice = (
  block: { type: string; props?: unknown },
  sells: (type: string, props: unknown) => boolean
): boolean =>
  !OTHERS_PRICES.has(block.type) &&
  hasPrice(block.props) &&
  !sells(block.type, block.props);
