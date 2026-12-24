// Which sections show a price of the creator's own, for the reminder to add
// a Refund policy and a Legal notice (#664). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { showsOwnPrice } from './shown-prices.ts';

const no = () => false;
const shows = (type: string, props: unknown) =>
  showsOwnPrice({ type, props }, no);

test('a typed price counts, wherever the section keeps it', () => {
  assert.equal(shows('booking-card', { price: '$40' }), true);
  assert.equal(shows('link-card', { price: { value: '€12' } }), true);
  assert.equal(
    shows('collection', {
      items: [{ title: 'A' }, { price: { value: '₹500' } }],
    }),
    true
  );
  assert.equal(
    shows('media-kit', { rates: [{ name: 'Reel', price: '$300' }] }),
    true
  );
  assert.equal(shows('membership-card', { price: '₹५००' }), true);
});

test('no amount, no reminder', () => {
  for (const props of [
    { price: 'Free' },
    { price: '$0' },
    { price: '' },
    { price: { value: '', note: '3 left' } },
    { title: 'Under $40', links: [] },
    null,
    undefined,
  ])
    assert.equal(shows('link-card', props), false, JSON.stringify(props));
});

test('other sellers’ prices and Levuche’s own products are left out', () => {
  assert.equal(
    shows('top-picks', { picks: [{ name: 'Lamp', price: '$40' }] }),
    false
  );
  assert.equal(
    showsOwnPrice(
      { type: 'booking-card', props: { price: '$40' } },
      () => true
    ),
    false
  );
});
