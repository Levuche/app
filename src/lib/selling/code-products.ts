/*
 * The products a discount code works on (#263), as its form offers them.
 * Apart from codes.ts, which the sites Worker loads, since reading the rows
 * brings the Products table's own rules along.
 */
import { takesCodes } from './codes.ts';
import { MEMBERSHIP_TYPE } from './memberships.ts';
import { type PriceInWords, readLivePrice } from './price-terms.ts';
import { productRows } from './product-rows.ts';
import { TIP_TYPE } from './tips.ts';

/**
 * The page's products a code works on, for its form to pick from, and the
 * currencies its prices are in, the most used first (USD with none).
 */
export function codeProducts(
  items: readonly unknown[],
  words: PriceInWords
): {
  products: { id: string; title: string; price: string; currency: string }[];
  currencies: string[];
} {
  const uses = new Map<string, number>();
  const currencyOf = new Map<string, string>();
  const priced = items.filter((item) => {
    if (typeof item !== 'object' || item === null) return false;
    const { status, typeKey, variants } = item as Record<string, unknown>;
    // Nor a membership yet: its first payment may be a free trial's.
    if (
      typeKey === TIP_TYPE ||
      typeKey === MEMBERSHIP_TYPE ||
      status === 'archived'
    )
      return false;
    const prices = (Array.isArray(variants) ? variants : []).flatMap(
      (one: { prices?: unknown } | null) =>
        Array.isArray(one?.prices) ? one.prices : []
    );
    // A service whose every package has a deposit takes none.
    if (prices.length && prices.every((one) => one?.deposit)) return false;
    const price = readLivePrice(prices[0]);
    if (!price.currency || price.amount === null || !takesCodes(price))
      return false;
    const currency = price.currency.toLowerCase();
    uses.set(currency, (uses.get(currency) ?? 0) + 1);
    currencyOf.set(String((item as { _id?: unknown })._id), currency);
    return true;
  });
  const currencies = [...uses].sort((a, b) => b[1] - a[1]).map(([one]) => one);
  return {
    products: productRows(priced, { onPage: {}, sold: null, words }).map(
      ({ id, title, price }) => ({
        id,
        title,
        price,
        currency: currencyOf.get(id) ?? '',
      })
    ),
    currencies: currencies.length ? currencies : ['usd'],
  };
}
