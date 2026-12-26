import assert from 'node:assert/strict';
import test from 'node:test';
import {
  asksToStart,
  BLOCKED_BUYER_COUNTRIES,
  buyerAllowed,
  buyerCountryOf,
  buyerPlaceOf,
  closedPlace,
} from './buyer-countries.ts';

const at = (country: string | null, region: string | null = null) => ({
  country,
  region,
});

/** Nothing is sold or given here. */
const NOTHING = ['CU', 'IR', 'KP', 'SY', 'RU', 'BY'];
/** Crimea, Sevastopol, Donetsk and Luhansk. */
const REGIONS = ['43', '40', '14', '09'];
const EUROPE = ['DE', 'FR', 'IE', 'MT', 'CY', 'MC'];
const FIRST_SALE_TAX = ['IN', 'BR', 'MX'];

test('downloads, paid calls and goods stay out of the EU, the UK, India, Brazil and Mexico', () => {
  assert.equal(BLOCKED_BUYER_COUNTRIES.size, 39);
  for (const typeKey of ['download', 'call', 'physical', 'new-kind', undefined])
    for (const country of [
      ...EUROPE,
      ...['GB', 'IM'],
      ...FIRST_SALE_TAX,
      ...NOTHING,
    ])
      assert.equal(
        buyerAllowed(at(country), { typeKey }),
        false,
        `${typeKey} ${country}`
      );
  // Near the EU but outside it, and elsewhere: sold.
  for (const country of ['US', 'CA', 'AU', 'NZ', 'NO', 'CH', 'IS'])
    assert.equal(buyerAllowed(at(country), { typeKey: 'download' }), true);
  // Close by but outside the EU's and the UK's VAT areas: sold.
  for (const country of ['JE', 'GG', 'GI', 'AX', 'AD', 'SM'])
    assert.equal(buyerAllowed(at(country), { typeKey: 'download' }), true);
});

test('tips and what’s free go everywhere but the closed places', () => {
  for (const what of [{ typeKey: 'tip' }, { free: true }]) {
    for (const country of [
      ...EUROPE,
      ...['GB', 'IM', 'US', 'UA'],
      ...FIRST_SALE_TAX,
    ])
      assert.equal(buyerAllowed(at(country), what), true, country);
    for (const country of NOTHING)
      assert.equal(buyerAllowed(at(country), what), false, country);
    for (const region of REGIONS)
      assert.equal(buyerAllowed(at('UA', region), what), false, region);
  }
});

test('custom work is sold in the UK too, and not yet in the EU, India, Brazil or Mexico', () => {
  const work = { typeKey: 'service' };
  for (const country of ['GB', 'IM', 'US', 'CH'])
    assert.equal(buyerAllowed(at(country), work), true, country);
  for (const country of [...EUROPE, ...FIRST_SALE_TAX, ...NOTHING])
    assert.equal(buyerAllowed(at(country), work), false, country);
  // Its buyer there is asked before the work starts.
  assert.deepEqual(['GB', 'IM', 'US', 'IE', null].map(asksToStart), [
    true,
    true,
    false,
    false,
    false,
  ]);
});

test('a closed place is a whole country, or a region of one', () => {
  for (const country of NOTHING)
    assert.equal(closedPlace(at(country)), true, country);
  for (const region of REGIONS)
    assert.equal(closedPlace(at('UA', region)), true, region);
  // The rest of Ukraine, and the same codes in another country, are open.
  for (const place of [
    at('UA'),
    at('UA', '30'),
    at('FR', '43'),
    at('US', '14'),
    at('GB'),
    at(null),
  ])
    assert.equal(closedPlace(place), false, JSON.stringify(place));
});

test('a buyer whose country isn’t known can’t buy or claim', () => {
  assert.equal(buyerAllowed(at(null)), false);
  assert.equal(buyerAllowed(at(null), { free: true }), false);
  assert.equal(buyerAllowed(at(null), { typeKey: 'tip' }), false);
  for (const unknown of [undefined, null, '', 'XX', 'T1', 'usa', 7])
    assert.equal(buyerCountryOf(unknown), null, String(unknown));
  assert.equal(buyerCountryOf('us'), 'US');
  assert.equal(buyerCountryOf('GB'), 'GB');
});

test('the place is read from Cloudflare’s own words, and nothing else', () => {
  assert.deepEqual(
    buyerPlaceOf({ country: 'ua', regionCode: '43' }),
    at('UA', '43')
  );
  assert.deepEqual(buyerPlaceOf({ country: 'US' }), at('US'));
  for (const odd of [undefined, null, 'US', {}, { country: 'T1' }])
    assert.deepEqual(buyerPlaceOf(odd), at(null));
  assert.deepEqual(
    buyerPlaceOf({ country: 'US', regionCode: 'far too long' }),
    at('US')
  );
});
