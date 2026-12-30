// The yearly limit on Levuche's fee, as Buildbase answers it. Every amount
// here is MADE UP. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feeYearState, readFeeLimit, readFeeYear } from './fee-year.ts';

const YEAR = {
  currency: 'USD',
  limit: 7000,
  paid: 1234,
  startsAt: '2027-02-03T10:00:00.000Z',
  endsAt: '2028-02-03T10:00:00.000Z',
};

test('a limit and a year read as Buildbase sends them', () => {
  assert.deepEqual(readFeeLimit({ currency: 'USD', amount: 7000 }), {
    currency: 'usd',
    amount: 7000,
  });
  assert.deepEqual(readFeeYear(YEAR), { ...YEAR, currency: 'usd' });
});

test('an older Buildbase, no limit, or anything odd is no limit at all', () => {
  for (const value of [
    undefined,
    null,
    'x',
    {},
    { currency: 'usd', amount: 0 },
    { currency: 'usd', amount: -1 },
    { currency: 'usd', amount: 1.5 },
    { currency: 'dollars', amount: 7000 },
  ])
    assert.equal(readFeeLimit(value), null);
  for (const value of [
    undefined,
    null,
    {},
    { ...YEAR, limit: 0 },
    { ...YEAR, paid: 'some' },
  ])
    assert.equal(readFeeYear(value), null);
});

test('a year is both of its dates or neither, and never over the limit', () => {
  const half = readFeeYear({ ...YEAR, endsAt: 'soon' });
  assert.deepEqual([half?.startsAt, half?.endsAt], [null, null]);
  assert.equal(readFeeYear({ ...YEAR, paid: 9000 })?.paid, 7000);
});

test('what the Store says about it', () => {
  const state = (over: object) =>
    feeYearState(readFeeYear({ ...YEAR, ...over })!);
  assert.equal(state({ paid: 0, startsAt: null, endsAt: null }), 'not-started');
  assert.equal(state({}), 'counting');
  assert.equal(state({ paid: 0 }), 'counting');
  assert.equal(state({ paid: 7000 }), 'reached');
});
