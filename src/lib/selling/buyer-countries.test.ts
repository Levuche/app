import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BLOCKED_BUYER_COUNTRIES,
  buyerAllowed,
  buyerCountryOf,
} from './buyer-countries.ts';

test('only the EU, the UK, the Isle of Man and Monaco are kept out', () => {
  assert.equal(BLOCKED_BUYER_COUNTRIES.size, 30);
  for (const country of ['DE', 'FR', 'IE', 'MT', 'CY', 'GB', 'IM', 'MC'])
    assert.equal(buyerAllowed(country), false, country);
  // Near the EU but outside it, and the owner's open choice (#183): sold.
  for (const country of ['US', 'CA', 'NO', 'CH', 'IS', 'IN', 'BR', 'MX'])
    assert.equal(buyerAllowed(country), true, country);
  // Close by but outside the EU's and the UK's VAT areas: sold.
  for (const country of ['JE', 'GG', 'GI', 'AX', 'AD', 'SM'])
    assert.equal(buyerAllowed(country), true, country);
});

test('a buyer whose country isn’t known can’t buy', () => {
  assert.equal(buyerAllowed(null), false);
  for (const unknown of [undefined, null, '', 'XX', 'T1', 'usa', 7])
    assert.equal(buyerCountryOf(unknown), null, String(unknown));
  assert.equal(buyerCountryOf('us'), 'US');
  assert.equal(buyerCountryOf('GB'), 'GB');
});
