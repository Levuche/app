// How an order of custom work is going (#395). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { downloadAs, dueAt, serviceStateOf } from './service-progress.ts';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const NEW = { startedAt: null, deliveredAt: null, dueAt: null };
const PAST = '2026-12-10T11:59:59.000Z';

test('an order is due whole days after it was paid, whatever the clocks do', () => {
  // Across the last Sunday of October and March, when clocks change.
  for (const at of ['2026-10-20T09:30:00.000Z', '2027-03-25T23:59:00.000Z']) {
    const paid = new Date(at);
    assert.equal(dueAt(paid, 7).getTime() - paid.getTime(), 7 * 86_400_000);
  }
});

test('each state follows the money first, then the work', () => {
  const state = (standing: Parameters<typeof serviceStateOf>[0], order = {}) =>
    serviceStateOf(standing, { ...NEW, ...order }, NOW);
  assert.equal(state('confirming'), null);
  assert.equal(state('not-completed'), null);
  for (const held of ['paid', 'part-paid', 'partly-refunded', 'disputed'])
    assert.equal(
      state(held as Parameters<typeof serviceStateOf>[0]),
      'requested'
    );
  assert.equal(state('paid', { startedAt: PAST }), 'in-progress');
  assert.equal(state('paid', { startedAt: PAST, dueAt: PAST }), 'late');
  assert.equal(state('paid', { dueAt: NOW.toISOString() }), 'requested');
  assert.equal(state('paid', { dueAt: PAST, deliveredAt: PAST }), 'delivered');
  assert.equal(state('refunded', { deliveredAt: PAST }), 'refunded');
});

test('a file’s name can’t break out of the header it’s sent in', () => {
  const said = downloadAs('a"; filename=evil.html\r\nX: 1é.png');
  assert.doesNotMatch(said, /[\r\n]/);
  assert.equal(said.split('"').length, 3);
  assert.match(said, /^attachment; /);
  assert.match(said, /filename\*=UTF-8''a%22%3B%20filename%3Devil/);
  assert.match(downloadAs(''), /filename="file"/);
});
