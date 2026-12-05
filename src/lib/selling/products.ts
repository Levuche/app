/*
 * The page's products, as a selling section's product picker lists them
 * (#188): the workspace's own items in Buildbase (workspaces.items.list,
 * read in src/lib/selling.ts, the only code that asks Buildbase about
 * selling), each with the one price the section sells it at.
 *
 * Pure, and safe in the browser: the editor draws the picker, the locked
 * price and the preview from these. A section's price is always the
 * product's (levuche-selling rule 2), never typed.
 */
import { cleanItemSell, type ItemSell } from '@levuche/ui';
import { formatPrice } from '../billing.ts';
import type { LiveItem } from './gates.ts';

/** One product a selling section can sell. */
export interface Product {
  itemId: string;
  title: string;
  typeKey: string;
  variantId: string;
  priceId: string;
  /** Minor units (cents). */
  amount: number;
  currency: string;
  /** The price in words, as the section shows it: "$12.00". */
  price: string;
  /** The item as the publish checks compare it (sellingGates). */
  item: LiveItem;
}

/**
 * A product from one of the workspace's items, or null when a creator's
 * page can't sell it: another seller's (rule 3), or no fixed price to show
 * (free claims and pay what you want come with more selling types, #200).
 * The section sells the item's first variant at its first price, as
 * Buildbase lists them; a price change retires the old price, so the
 * first one left is the price now.
 */
export function productFromItem(
  item: LiveItem,
  workspaceId: string
): Product | null {
  if (item.seller.type !== 'workspace' || item.seller.id !== workspaceId)
    return null;
  const variant = item.variants[0];
  const price = variant?.prices[0];
  if (!variant || !price || price.amount === null) return null;
  return {
    itemId: item.id,
    title: item.title,
    typeKey: item.typeKey,
    variantId: variant.id,
    priceId: price.id,
    amount: price.amount,
    currency: price.currency,
    price: formatPrice({ amount: price.amount, currency: price.currency }),
    item,
  };
}

/** The `sell` ref a section saves for a product. */
export const sellFor = (product: Product): ItemSell => ({
  itemId: product.itemId,
  variantId: product.variantId,
  priceId: product.priceId,
});

/**
 * The product a section's saved `sell` names, by item, among the page's
 * products; null when it names none of them (gone, unpublished, or not
 * this page's). Its price is the product's now, which the panel and the
 * preview show: a changed price is confirmed again on the sale card.
 */
export function productOf(
  sell: unknown,
  products: readonly Product[] | null | undefined
): Product | null {
  const ref = cleanItemSell(sell);
  if (!ref || !products) return null;
  return products.find((one) => one.itemId === ref.itemId) ?? null;
}

/**
 * The title a pick leaves on the section: the product's, unless the
 * creator wrote their own. A title still the old product's name (or
 * empty) follows the new product.
 */
export function titleAfterPick(
  title: unknown,
  previous: Product | null,
  picked: Product
): string {
  const now = typeof title === 'string' ? title.trim() : '';
  return !now || (previous && now === previous.title) ? picked.title : now;
}
