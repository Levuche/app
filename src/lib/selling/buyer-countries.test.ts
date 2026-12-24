import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BLOCKED_BUYER_COUNTRIES,
  buyerAllowed,
  buyerCountryOf,
} from './buyer-countries.ts';

test('only the EU, the UK with the Isle of Man and Monaco, India, Brazil and Mexico, and Cuba, Iran and North Korea are kept out', () => {
  assert.equal(BLOCKED_BUYER_COUNTRIES.size, 36);
  for (const country of ['DE', 'FR', 'IE', 'MT', 'CY', 'GB', 'IM', 'MC'])
    assert.equal(buyerAllowed(country), false, country);
  // Tax from the first sale there (#1454): nothing paid is sold.
  for (const country of ['IN', 'BR', 'MX'])
    assert.equal(buyerAllowed(country), false, country);
  // Under US sanctions.
  for (const country of ['CU', 'IR', 'KP'])
    assert.equal(buyerAllowed(country), false, country);
  // Near the EU but outside it, and elsewhere: sold.
  for (const country of ['US', 'CA', 'AU', 'NZ', 'NO', 'CH', 'IS'])
    assert.equal(buyerAllowed(country), true, country);
  // Close by but outside the EU's and the UK's VAT areas: sold.
  for (const country of ['JE', 'GG', 'GI', 'AX', 'AD', 'SM'])
    assert.equal(buyerAllowed(country), true, country);
});

test('what’s free is still given in India, Brazil and Mexico, never in the EU, the UK or a sanctioned country (#1454)', () => {
  for (const country of ['IN', 'BR', 'MX', 'US'])
    assert.equal(buyerAllowed(country, { free: true }), true, country);
  for (const country of ['DE', 'GB', 'IM', 'MC', 'CU', 'IR', 'KP'])
    assert.equal(buyerAllowed(country, { free: true }), false, country);
});

test('a buyer whose country isn’t known can’t buy', () => {
  assert.equal(buyerAllowed(null), false);
  assert.equal(buyerAllowed(null, { free: true }), false);
  for (const unknown of [undefined, null, '', 'XX', 'T1', 'usa', 7])
    assert.equal(buyerCountryOf(unknown), null, String(unknown));
  assert.equal(buyerCountryOf('us'), 'US');
  assert.equal(buyerCountryOf('GB'), 'GB');
});
