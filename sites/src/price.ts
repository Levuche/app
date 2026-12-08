// The fetch lives with the parsing in the app's lib, so /claim reads the
// same price (#566).
export { sitePrice, type PriceConfig } from '../../src/lib/site-price.ts';

/**
 * The intro's "Pay once." line: the price when it's known, else none
 * rather than a wrong one (#284).
 */
export const payOnceWords = (price: string | null) =>
  price
    ? `${price} per page, with no monthly fee.`
    : 'Once per page, with no monthly fee.';

/** levuche.page's description for search and sharing, with the price if known. */
export const introDescription = (price: string | null) =>
  `Levuche turns your Instagram link into a small website in your own brand. ${
    price ? `Pay ${price} once.` : 'Pay once per page.'
  }`;
