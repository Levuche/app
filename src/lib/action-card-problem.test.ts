// A booking or membership card with a price needs a link or a product, or
// visitors see a price with nothing to press (#256). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { blockProblems } = await import('./blocks.ts');

const BOOK = 'Add a link where people can book, or remove the price.';
const JOIN = 'Add a link where people can join, or remove the price.';

test('a booking card with a price and no link needs a fix', () => {
  const card = { title: '1:1 call', duration: '30 min', price: '₹1,500' };
  assert.ok(blockProblems('booking-card', card).includes(BOOK));
  assert.ok(
    !blockProblems('booking-card', {
      ...card,
      href: 'https://cal.com/someone/30min',
    }).includes(BOOK)
  );
  // A product to sell is a way to book too.
  assert.ok(
    !blockProblems('booking-card', { ...card, sell: { item: 'x' } }).includes(
      BOOK
    )
  );
  // With no price there's nothing promised, so no problem.
  assert.ok(!blockProblems('booking-card', { title: 'Call' }).includes(BOOK));
  assert.ok(
    !blockProblems('booking-card', { title: 'Call', price: '  ' }).includes(
      BOOK
    )
  );
});

test('a membership card with a price and no link needs a fix', () => {
  const tier = { title: 'Studio circle', price: '$5', period: 'month' };
  assert.ok(blockProblems('membership-card', tier).includes(JOIN));
  assert.ok(
    !blockProblems('membership-card', {
      ...tier,
      href: 'https://example.com/join',
    }).includes(JOIN)
  );
});

test('other sections never get the card rule', () => {
  for (const problem of blockProblems('link-card', {
    title: 'Shop',
    price: '$5',
  }))
    assert.ok(problem !== BOOK && problem !== JOIN);
});
