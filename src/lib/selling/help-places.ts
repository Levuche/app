import type { SellingTab } from './tabs';

/**
 * Where each Selling screen's Help button opens (app#1040): a guide, and
 * the heading in it that explains that screen's words. The headings are
 * in docs/help/selling.md; help-places.test.ts fails when one is renamed
 * without this list.
 */
export const SELLING_HELP: Record<
  SellingTab,
  { guide: 'selling' | 'selling-tax'; place?: string }
> = {
  overview: { guide: 'selling', place: 'overview' },
  products: { guide: 'selling', place: 'products' },
  orders: { guide: 'selling', place: 'orders-and-refunds' },
  requests: { guide: 'selling', place: 'requests' },
  bookings: { guide: 'selling', place: 'bookings' },
  emails: { guide: 'selling', place: 'emails-to-buyers' },
  // Its own part of the guide comes with app#1027, once it's switched on.
  affiliates: { guide: 'selling', place: 'overview' },
  payouts: { guide: 'selling', place: 'payouts' },
  documents: { guide: 'selling', place: 'payouts' },
  bank: { guide: 'selling', place: 'payouts' },
  details: { guide: 'selling', place: 'seller-details' },
  tax: { guide: 'selling-tax' },
  shipping: { guide: 'selling', place: 'products-you-ship' },
  setup: { guide: 'selling', place: 'before-your-page-can-sell' },
};
