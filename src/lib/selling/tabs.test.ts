import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SELLING_TABS, sellingTabOf, sellingTabPath } from './tabs.ts';

test('a tab comes from the address, Overview otherwise', () => {
  for (const tab of SELLING_TABS) assert.equal(sellingTabOf(tab), tab);
  assert.equal(sellingTabOf(['orders', 'products']), 'orders');
  assert.equal(sellingTabOf(undefined), 'overview');
  assert.equal(sellingTabOf('nope'), 'overview');
  assert.equal(sellingTabOf('__proto__'), 'overview');
});

test('Overview keeps the row’s old address; the others add their tab', () => {
  assert.equal(
    sellingTabPath('w1', 'overview'),
    '/sites/w1/settings?open=selling#selling'
  );
  assert.equal(
    sellingTabPath('w1', 'orders'),
    '/sites/w1/settings?open=selling&tab=orders#selling'
  );
});
