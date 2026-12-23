// How many digits a currency's smallest unit has (#1216): what Stripe and
// Buildbase charge in, never what Intl shows, and the same as the ui's own
// table wherever a product can be priced. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import { formatPrice, priceValue } from './billing.ts';
import { minorDigits } from './currency.ts';

const ui = await import('@levuche/ui');

/** The currencies Intl shows with no decimals but the ui's table doesn't. */
const HUNDREDTHS =
  'AFN ALL COP HUF IDR IRR KPW LAK LBP MMK PKR SLL SOS SYP YER'.split(' ');

/**
 * The currencies Buildbase takes a product's price in: those it has
 * Stripe's minimum charge for (its commerce/prices.ts).
 */
const PRICED =
  'usd aed ars cop idr ils krw php zar aud brl cad chf czk dkk eur gbp hkd huf inr jpy mxn myr nok nzd pln ron sek sgd thb'.split(
    ' '
  );

test('a currency’s digits are what it is charged in', () => {
  assert.equal(minorDigits('usd'), 2);
  assert.equal(minorDigits('JPY'), 0);
  assert.equal(minorDigits(' kwd '), 3);
  // Stripe takes these two its own way.
  assert.equal(minorDigits('isk'), 2);
  assert.equal(minorDigits('mga'), 0);
  assert.equal(minorDigits('iqd'), 3);
  assert.equal(minorDigits('not a currency'), 2);
  assert.equal(minorDigits(''), 2);
});

for (const code of HUNDREDTHS)
  test(`${code} is charged in hundredths, whatever Intl shows`, () => {
    assert.equal(minorDigits(code), 2);
    assert.equal(
      formatPrice({ amount: 500000, currency: code }),
      `${code}\u00a05,000`
    );
    assert.equal(priceValue({ amount: 500000, currency: code }), 5000);
    // A part of a unit is never dropped: it's what the buyer pays.
    assert.equal(
      formatPrice({ amount: 500050, currency: code }),
      `${code}\u00a05,000.50`
    );
  });

test('the app and the ui read every currency a product can have alike', () => {
  for (const code of [...PRICED, ...HUNDREDTHS, 'IQD'])
    assert.equal(minorDigits(code), ui.minorDigits(code), code);
});

test('a tip jar’s label and the buy page say the same amount', () => {
  for (const code of PRICED)
    assert.equal(
      ui.minorAmount(500000, code, 'en'),
      formatPrice({ amount: 500000, currency: code }),
      code
    );
});
