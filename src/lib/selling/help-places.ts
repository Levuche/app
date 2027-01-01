import type { ProductKind } from './product-rows';
import type { SellingTab } from './tabs';

type HelpPlace = {
  guide: 'selling' | 'selling-tax' | 'free-downloads' | 'courses';
  place?: string;
};

/**
 * Where each Selling screen's Help button opens (app#1040): a guide, and
 * the heading in it that explains that screen's words. The headings are
 * in docs/help/selling.md; help-places.test.ts fails when one is renamed
 * without this list.
 */
export const SELLING_HELP: Record<SellingTab, HelpPlace> = {
  overview: { guide: 'selling', place: 'overview' },
  products: { guide: 'selling', place: 'products' },
  courses: { guide: 'courses' },
  codes: { guide: 'selling', place: 'discount-codes' },
  orders: { guide: 'selling', place: 'orders-and-refunds' },
  requests: { guide: 'selling', place: 'requests' },
  bookings: { guide: 'selling', place: 'bookings' },
  members: { guide: 'selling', place: 'members' },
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

/** Where Help in a product's own sheet opens, by what kind it is. */
export const PRODUCT_HELP: Record<ProductKind, HelpPlace> = {
  download: { guide: 'selling', place: 'products' },
  free: { guide: 'free-downloads' },
  tip: { guide: 'selling', place: 'products' },
  call: { guide: 'selling', place: 'a-calls-hours' },
  shipped: { guide: 'selling', place: 'products-you-ship' },
  service: { guide: 'selling', place: 'a-service' },
  membership: { guide: 'selling', place: 'a-membership' },
};

/** Where Help in an order's sheet opens. */
export const ORDER_HELP: HelpPlace = {
  guide: 'selling',
  place: 'orders-and-refunds',
};
