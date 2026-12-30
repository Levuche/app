// Which currency a place sees and pays in, and that a currency is only used
// once every add-on has a price in it. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IAddOnOffers, ScopedActions } from '@buildbase/sdk';
import {
  addOnsPricedIn,
  currencyOf,
  DEFAULT_CURRENCY,
  offersIn,
} from './place-currency.ts';

test('a country reads as its own currency', () => {
  assert.equal(currencyOf('IN'), 'inr');
  assert.equal(currencyOf('in'), 'inr');
  assert.equal(currencyOf('GB'), 'gbp');
  assert.equal(currencyOf('AE'), 'aed');
  assert.equal(currencyOf('DE'), 'eur');
  assert.equal(currencyOf('US'), 'usd');
});

test('dollars for a country with no line and a place that can’t be told', () => {
  for (const place of ['KE', 'XX', 'T1', '', null, undefined, 7, 'INDIA'])
    assert.equal(currencyOf(place), DEFAULT_CURRENCY);
});

/** Buildbase's answer with each add-on at `prices`, null for one unpriced. */
const answer = (
  currency: string,
  prices: (number | null)[],
  locked = false
): IAddOnOffers =>
  ({
    currency,
    locked,
    offers: prices.map((amount, i) => ({
      slug: `add-on-${i}`,
      price: amount === null ? null : { currency, amount },
    })),
  }) as unknown as IAddOnOffers;

/** A list that answers rupees as given and dollars always, and what it was asked. */
function lists(rupees: IAddOnOffers) {
  const asked: string[] = [];
  return {
    asked,
    list: async (currency: string) => {
      asked.push(currency);
      return currency === 'usd' ? answer('usd', [900, 2900]) : rupees;
    },
  };
}

test('a currency is used when every add-on has a price in it', async () => {
  const { asked, list } = lists(answer('inr', [90000, 290000]));
  assert.equal((await offersIn(list, 'inr')).currency, 'inr');
  assert.deepEqual(asked, ['inr']);
});

test('one add-on without a price sends the whole screen to dollars', async () => {
  for (const prices of [
    [90000, null],
    [null, null],
  ]) {
    const { asked, list } = lists(answer('inr', prices));
    assert.equal((await offersIn(list, 'inr')).currency, 'usd');
    assert.deepEqual(asked, ['inr', 'usd']);
  }
});

test('a page that paid before keeps its currency', async () => {
  // Asked in rupees, Buildbase answers in the dollars it paid in.
  const { asked, list } = lists(answer('usd', [null, 2000], true));
  assert.equal((await offersIn(list, 'inr')).locked, true);
  assert.deepEqual(asked, ['inr']);
});

test('dollars are asked for by name, once', async () => {
  const { asked, list } = lists(answer('inr', []));
  await offersIn(list, 'usd');
  assert.deepEqual(asked, ['usd']);
});

test('every list names a currency, and a purchase goes on as it came', async () => {
  const calls: unknown[] = [];
  const addOns = {
    list: async (id: string, options: { currency: string }) => {
      calls.push(['list', id, options]);
      return answer(options.currency, [900]);
    },
    purchase: async (id: string, request: unknown) => {
      calls.push(['purchase', id, request]);
      return { kind: 'checkout' };
    },
  } as unknown as ScopedActions['addOns'];
  const here = addOnsPricedIn(addOns, () => 'inr');
  await here.list('ws-1');
  const request = { offerSlug: 'page', currency: 'inr' } as never;
  await here.purchase('ws-1', request);
  assert.deepEqual(calls, [
    ['list', 'ws-1', { currency: 'inr' }],
    ['purchase', 'ws-1', request],
  ]);
});
