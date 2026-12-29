import { formatPrice } from '@/lib/billing';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import type { OrderWords } from './orders-view';

const STANDING = CREATOR_SELLING_WORDS.sales.standing;

/**
 * How an order's standing and money read on Selling > Orders (#1065): in
 * its search, its rows and its CSV, so a search finds what the row shows.
 */
export const ORDER_WORDS: OrderWords = {
  standing: (standing) =>
    (STANDING as Record<string, string>)[standing] ?? standing,
  money: (amount, currency) => formatPrice({ amount, currency }),
  paidOf: CREATOR_SELLING_WORDS.ordersTable.paidOf,
  firstTime: CREATOR_SELLING_WORDS.ordersTable.firstTime,
};
