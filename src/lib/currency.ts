/**
 * How many digits a currency's smallest unit has when Buildbase and Stripe
 * charge an amount: 2 for USD (cents), 0 for JPY, 3 for KWD (#1216).
 *
 * This is a table and not `Intl`'s own count, because the two are different
 * questions. `Intl` says how an amount is usually shown, and shows COP,
 * HUF, IDR and a dozen others with no decimals; Stripe still charges them
 * in hundredths, so 500000 COP is a sale of COP 5,000. Read with `Intl`,
 * the app would show a price a hundred times what the buyer pays. `Intl`'s
 * answer also moves with the browser's and the server's version.
 *
 * The lists are Stripe's (docs.stripe.com/currencies, zero-decimal and
 * three-decimal), the same ones Buildbase keeps. ISK is 2, as Stripe takes
 * it. `@levuche/ui`'s `minorDigits` agrees for every currency Buildbase
 * lets a seller price in (currency.test.ts).
 */
const NO_DIGITS = new Set(
  'BIF CLP DJF GNF JPY KMF KRW MGA PYG RWF UGX VND VUV XAF XOF XPF'.split(' ')
);
const THREE_DIGITS = new Set('BHD IQD JOD KWD LYD OMR TND'.split(' '));

/** A currency's minor digits: 2 for usd, 0 for jpy; 2 when it isn't known. */
export function minorDigits(currency: string): number {
  const code = currency.trim().toUpperCase();
  return NO_DIGITS.has(code) ? 0 : THREE_DIGITS.has(code) ? 3 : 2;
}
