import assert from 'node:assert/strict';
import test from 'node:test';
import {
  matchesSearch,
  pageOf,
  readTableQuery,
  tableHref,
  tableWhen,
} from './table.ts';

test('the query is read from the address, with safe defaults', () => {
  assert.deepEqual(readTableQuery({}), { q: '', state: '', page: 1, rest: {} });
  assert.deepEqual(
    readTableQuery({ q: '  maya ', state: 'claimed', page: '3' }),
    { q: 'maya', state: 'claimed', page: 3, rest: {} }
  );
  assert.deepEqual(
    readTableQuery({ section: 's1', from: '2026-12-01', done: 'made', tz: '' })
      .rest,
    { section: 's1', from: '2026-12-01' }
  );
  assert.equal(readTableQuery({ page: '-2' }).page, 1);
  assert.equal(readTableQuery({ page: 'x' }).page, 1);
  assert.equal(readTableQuery({ q: ['a', 'b'] }).q, 'a');
});

test('search matches every word in any of the texts', () => {
  assert.ok(matchesSearch('', ['x']));
  assert.ok(matchesSearch('MAYA make', ['maya.makes', null]));
  assert.ok(matchesSearch('maya t-1', ['maya', 't-1']));
  assert.ok(!matchesSearch('maya zed', ['maya']));
});

test('pages hold per rows, and a page past the end shows the last', () => {
  const rows = Array.from({ length: 45 }, (_, i) => i);
  const second = pageOf(rows, 2, 20);
  assert.deepEqual(
    [second.rows[0], second.page, second.pages, second.from, second.to],
    [20, 2, 3, 21, 40]
  );
  assert.equal(pageOf(rows, 9, 20).page, 3);
  assert.deepEqual(pageOf([], 1), {
    rows: [],
    page: 1,
    pages: 1,
    total: 0,
    from: 0,
    to: 0,
  });
});

test('links keep the rest of the query and drop empty parts', () => {
  const query = { q: 'maya', state: 'shared', page: 2 };
  assert.equal(tableHref('/t', query), '/t?q=maya&state=shared&page=2');
  assert.equal(tableHref('/t', query, { state: '', page: 1 }), '/t?q=maya');
  assert.equal(tableHref('/t', { q: '', state: '', page: 1 }), '/t');
  // Other parameters a screen keeps (a section, a date range) carry over.
  const answers = readTableQuery({
    section: 's1',
    to: '2026-12-08',
    page: '2',
  });
  assert.equal(
    tableHref('/a', answers, { page: 3 }),
    '/a?section=s1&to=2026-12-08&page=3'
  );
});

test('table dates say today, then the weekday, then the day', () => {
  const now = new Date('2026-12-11T15:00:00Z');
  const at = (iso: string) => tableWhen(new Date(iso), now, 'UTC');
  assert.equal(at('2026-12-11T14:02:00Z'), 'Today, 14:02');
  assert.equal(at('2026-12-07T09:40:00Z'), 'Mon, 9:40');
  assert.equal(at('2026-12-03T09:40:00Z'), '3 Dec');
  assert.equal(at('2025-12-03T09:40:00Z'), '3 Dec 2025');
});

test('a table date is in the reader’s time zone', () => {
  const now = new Date('2026-12-11T02:00:00Z');
  // At 21:00 on the 10th in New York, 20:30 there is still today,
  // though it's already the 11th in UTC.
  assert.equal(
    tableWhen(new Date('2026-12-11T01:30:00Z'), now, 'America/New_York'),
    'Today, 20:30'
  );
});
