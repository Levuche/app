import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  countryChoice,
  ELSEWHERE,
  fanPayoutMethods,
  firstPayoutMethod,
  STRIPE_PAYS_IN,
} from './fan-payout.ts';

test('the country box opens on theirs only where Stripe can pay', () => {
  assert.equal(STRIPE_PAYS_IN.length, 35);
  assert.equal(countryChoice('US'), 'US');
  assert.equal(countryChoice('IN'), ELSEWHERE);
  assert.equal(countryChoice(null), '');
});

test('the ways offered are the program’s, or all of Levuche’s once it closed', () => {
  assert.deepEqual(fanPayoutMethods(['transfer']), ['transfer']);
  assert.deepEqual(fanPayoutMethods(['paypal', 'transfer', 'manual']), [
    'paypal',
    'transfer',
  ]);
  assert.deepEqual(fanPayoutMethods(undefined), ['transfer', 'paypal']);
});

test('PayPal comes first where Stripe can’t pay, never over their own choice', () => {
  const both = fanPayoutMethods(['transfer', 'paypal']);
  assert.equal(firstPayoutMethod(both, null, 'US'), 'transfer');
  assert.equal(firstPayoutMethod(both, null, null), 'transfer');
  assert.equal(firstPayoutMethod(both, null, 'IN'), 'paypal');
  assert.equal(firstPayoutMethod(both, 'transfer', 'IN'), 'transfer');
  assert.equal(firstPayoutMethod(both, 'paypal', 'US'), 'paypal');
  assert.equal(firstPayoutMethod(['transfer'], null, 'IN'), 'transfer');
});
