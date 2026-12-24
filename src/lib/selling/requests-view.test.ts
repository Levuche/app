// The Requests screen's rows and groups (#395). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestOf, requestsShown } from './requests-view.ts';
import type { SaleDetail } from './sales.ts';
import type { ServiceOrder } from './service-progress.ts';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const day = (n: number) =>
  new Date(NOW.getTime() + n * 86_400_000).toISOString();

const sale = (id: string, over: Partial<SaleDetail> = {}) =>
  ({
    id,
    at: day(-1),
    standing: 'paid',
    title: 'Portrait',
    buyer: { name: 'Asha', email: 'asha@example.com' },
    total: 4000,
    paid: 4000,
    currency: 'usd',
    lines: [{ typeKey: 'service' }],
    ...over,
  }) as SaleDetail;
const kept = (over: Partial<ServiceOrder> = {}) =>
  ({
    title: 'Portrait',
    package: null,
    deliveryDays: 7,
    paidAt: day(-1),
    dueAt: day(6),
    startedAt: null,
    deliveredAt: null,
    ...over,
  }) as ServiceOrder;
const group = (over: Partial<ServiceOrder>, of: Partial<SaleDetail> = {}) =>
  requestOf(sale('a', of), kept(over), NOW)?.group;

test('each request is in one group', () => {
  assert.equal(group({}), 'new');
  assert.equal(group({ startedAt: day(-1) }), 'in-progress');
  assert.equal(group({ dueAt: day(2) }), 'due-soon');
  assert.equal(group({ startedAt: day(-1), dueAt: day(1) }), 'due-soon');
  assert.equal(group({ dueAt: day(-1) }), 'late');
  assert.equal(group({ dueAt: day(-1), deliveredAt: day(0) }), 'delivered');
  assert.equal(
    group({ deliveredAt: day(0) }, { standing: 'refunded' }),
    'refunded'
  );
  assert.equal(group({}, { standing: 'part-paid', paid: 2000 }), 'new');
});

test('only custom work kept here is a request', () => {
  assert.equal(requestOf(sale('a'), undefined, NOW), null);
  const download = { lines: [{ typeKey: 'download' }] } as Partial<SaleDetail>;
  assert.equal(requestOf(sale('a', download), kept(), NOW), null);
  // Paid, and nothing noticed yet: due from when it was paid.
  const fresh = requestOf(sale('a'), kept({ paidAt: null, dueAt: null }), NOW);
  assert.equal(fresh?.dueAt, day(6));
});

test('work to do comes first, the soonest due first, and groups filter', () => {
  const rows = [
    requestOf(sale('done'), kept({ dueAt: day(1), deliveredAt: day(0) }), NOW)!,
    requestOf(sale('later'), kept({ dueAt: day(6) }), NOW)!,
    requestOf(sale('late'), kept({ dueAt: day(-1) }), NOW)!,
  ];
  const shown = requestsShown(rows, undefined);
  assert.deepEqual(
    shown.rows.map((row) => row.id),
    ['late', 'later', 'done']
  );
  assert.equal(shown.counts.late, 1);
  assert.deepEqual(
    requestsShown(rows, 'late').rows.map((row) => row.id),
    ['late']
  );
  assert.equal(requestsShown(rows, 'made-up').group, '');
});
