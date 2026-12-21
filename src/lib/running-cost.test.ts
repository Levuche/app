// Levuche's running cost (#549): allowances, prices past them, R2's
// operation classes, the total, and cost per million visits. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  costLines,
  costPerMillionVisits,
  costTotal,
  monthSpan,
  PRICES,
  r2Class,
  r2StoragePrice,
  thisAndLastMonth,
  type Usage,
} from './running-cost.ts';

const amount = (usage: Usage, id: string, month = '2026-12') =>
  costLines(usage, month).find((one) => one.id === id)?.amount;

test('within the allowances, a month costs the plan alone', () => {
  const usage: Usage = {
    workers: [
      { name: 'levuche-app', requests: 4_000_000, cpuMs: 10_000_000 },
      { name: 'levuche-sites', requests: 5_000_000, cpuMs: 10_000_000 },
    ],
    d1: { rowsRead: 1e9, rowsWritten: 1e6, bytes: 2e9 },
    r2: { bytes: 5e9, classA: 1000, classB: 2e6 },
    analyticsPoints: 3e6,
    ownDomains: 4,
    visits: 2e6,
  };
  const lines = costLines(usage, '2026-12');
  assert.deepEqual(costTotal(lines), { amount: PRICES.base, complete: true });
  assert.equal(costPerMillionVisits(PRICES.base, usage.visits), 2.5);
});

test('past an allowance, only the part past it is charged', () => {
  const workers = [
    { name: 'a', requests: 8_000_000, cpuMs: 20_000_000 },
    { name: 'b', requests: 4_000_000, cpuMs: 20_000_000 },
  ];
  // 12M requests: 2M past 10M at $0.30 a million.
  assert.equal(amount({ workers }, 'worker-requests'), 0.6);
  // 40M ms: 10M past 30M at $0.02 a million.
  assert.equal(amount({ workers }, 'worker-cpu'), 0.2);
  // 51M rows written: 1M past 50M at $1 a million.
  assert.equal(
    amount({ d1: { rowsRead: 0, rowsWritten: 51e6, bytes: 0 } }, 'd1-written'),
    1
  );
  // 7 GB of database: 2 GB past 5 at $0.75.
  assert.equal(
    amount({ d1: { rowsRead: 0, rowsWritten: 0, bytes: 7e9 } }, 'd1-storage'),
    1.5
  );
  // 110 own domains: 10 past 100 at $0.10.
  assert.equal(amount({ ownDomains: 110 }, 'own-domains'), 1);
  // 2M class A: 1M past 1M at $4.50.
  assert.equal(
    amount({ r2: { bytes: 0, classA: 2e6, classB: 0 } }, 'r2-a'),
    4.5
  );
});

test('picture storage costs more from March 2027', () => {
  const r2 = { bytes: 20e9, classA: 0, classB: 0 };
  assert.equal(r2StoragePrice('2027-02'), 0.015);
  assert.equal(r2StoragePrice('2027-03'), 0.0185);
  assert.equal(amount({ r2 }, 'r2-storage', '2027-02'), 10 * 0.015);
  assert.equal(amount({ r2 }, 'r2-storage', '2027-04'), 10 * 0.0185);
});

test('Analytics Engine points cost nothing while Cloudflare doesn’t bill them', () => {
  assert.equal(amount({ analyticsPoints: 50e6 }, 'analytics'), 0);
});

test('a part that couldn’t be read leaves its lines unread and the total incomplete', () => {
  const lines = costLines({ ownDomains: 1 }, '2026-12');
  const workers = lines.find((one) => one.id === 'worker-requests')!;
  assert.equal(workers.used, null);
  assert.equal(workers.amount, null);
  assert.deepEqual(costTotal(lines), { amount: PRICES.base, complete: false });
});

test('no visits means no cost per million visits', () => {
  assert.equal(costPerMillionVisits(5, 0), null);
  assert.equal(costPerMillionVisits(5, undefined), null);
});

test('R2 operations sort into Cloudflare’s classes', () => {
  assert.equal(r2Class('PutObject'), 'A');
  assert.equal(r2Class('ListObjectsV2'), 'A');
  assert.equal(r2Class('CompleteMultipartUpload'), 'A');
  assert.equal(r2Class('GetObject'), 'B');
  assert.equal(r2Class('HeadObject'), 'B');
  assert.equal(r2Class('DeleteObject'), null);
  assert.equal(r2Class('AbortMultipartUpload'), null);
});

test('months', () => {
  assert.deepEqual(monthSpan('2026-12'), {
    from: '2026-12-01',
    to: '2027-01-01',
  });
  assert.deepEqual(monthSpan('2027-02'), {
    from: '2027-02-01',
    to: '2027-03-01',
  });
  assert.throws(() => monthSpan('2026-13'));
  assert.deepEqual(thisAndLastMonth(new Date('2027-01-05T00:00:00Z')), [
    '2027-01',
    '2026-12',
  ]);
  assert.deepEqual(thisAndLastMonth(new Date('2026-12-21T04:00:00Z')), [
    '2026-12',
    '2026-11',
  ]);
});
