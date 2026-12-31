import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SELLING_TABS,
  sellingTabAt,
  sellingTabOf,
  sellingTabPath,
} from './tabs.ts';

test('a screen comes from the address, Overview otherwise', () => {
  for (const tab of SELLING_TABS) assert.equal(sellingTabOf(tab), tab);
  assert.equal(sellingTabOf(['orders', 'products']), 'orders');
  assert.equal(sellingTabOf(undefined), 'overview');
  assert.equal(sellingTabOf('nope'), 'overview');
  assert.equal(sellingTabOf('__proto__'), 'overview');
});

test('the old Payments tab is Payouts now', () => {
  assert.equal(sellingTabOf('payments'), 'payouts');
});

test('Overview is /selling; the others are under it', () => {
  assert.equal(sellingTabPath('w1', 'overview'), '/sites/w1/selling');
  assert.equal(sellingTabPath('w1', 'orders'), '/sites/w1/selling/orders');
  assert.equal(sellingTabPath('w1', 'setup'), '/sites/w1/selling/setup');
  assert.equal(sellingTabPath('w1', 'bank'), '/sites/w1/selling/bank');
  assert.equal(sellingTabPath('w1', 'tax'), '/sites/w1/selling/tax');
  assert.equal(
    sellingTabPath('w1', 'documents'),
    '/sites/w1/selling/documents'
  );
});

test('an address names its screen', () => {
  for (const tab of SELLING_TABS)
    assert.equal(sellingTabAt(sellingTabPath('w1', tab)), tab);
  // A course's own screens, and a lesson's.
  for (const path of ['new', 'c1', 'c1/details', 'c1/lessons/l1'])
    assert.equal(sellingTabAt(`/sites/w1/selling/courses/${path}`), 'courses');
  assert.equal(sellingTabAt('/sites/w1/selling/orders/o1'), null);
  assert.equal(sellingTabAt('/sites/w1/selling/'), 'overview');
  assert.equal(sellingTabAt('/sites/w1/selling/nope'), null);
  assert.equal(sellingTabAt('/sites/w1/settings'), null);
});
