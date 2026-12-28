// What a discount code can work on (#263). Every product here is made up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../test/load-ui.ts';

const { codeProducts } = await import('./code-products.ts');
const { takesCodes } = await import('./codes.ts');

test('codes work on things with one price, never on tips or free things', () => {
  const item = (typeKey: string, price: object, over = {}) => ({
    _id: typeKey.padEnd(24, '0'),
    title: typeKey,
    typeKey,
    status: 'published',
    variants: [{ id: 'v', prices: [{ id: 'p', currency: 'USD', ...price }] }],
    ...over,
  });
  const read = codeProducts(
    [
      item('download', { mode: 'fixed', amount: 1200 }),
      item('call', { mode: 'fixed', amount: 2500, currency: 'eur' }),
      item('service', { mode: 'fixed', amount: 4000 }),
      item('part-now', {
        mode: 'fixed',
        amount: 4000,
        deposit: { percentBps: 5000 },
      }),
      item('tip', { mode: 'pwyw', minimum: 100 }),
      item('free-download', { mode: 'free' }),
      item('old', { mode: 'fixed', amount: 100 }, { status: 'archived' }),
      item('draft', {}, { variants: [] }),
      null,
    ],
    { free: 'Free' } as never
  );
  assert.deepEqual(
    read.products.map((one) => one.title),
    ['download', 'call', 'service']
  );
  assert.deepEqual(read.currencies, ['usd', 'eur']);
  assert.deepEqual(
    read.products.map((one) => one.currency),
    ['usd', 'eur', 'usd']
  );
  assert.deepEqual(codeProducts([], {} as never).currencies, ['usd']);
  assert.equal(takesCodes({ mode: 'fixed' }), true);
  assert.equal(takesCodes({ mode: 'pwyw' }), false);
  assert.equal(takesCodes({ mode: 'free' }), false);
});
