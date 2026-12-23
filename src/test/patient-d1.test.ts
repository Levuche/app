import assert from 'node:assert/strict';
import { test } from 'node:test';
import { patientD1 } from '../../e2e/patient-d1.mjs';

// The end-to-end tests' D1 waits while another program writes to its file
// (e2e/patient-d1.mjs), instead of failing a test at random.

const LOCKED = 'D1_ERROR: database is locked: SQLITE_BUSY';

/** A made-up D1 that answers `refusals` times with `message`, then works. */
function stub(refusals: number, message = LOCKED) {
  const asked: unknown[] = [];
  const answer = async (what: unknown) => {
    asked.push(what);
    if (asked.length <= refusals) throw new Error(message);
    return { results: [what] };
  };
  const statement = (sql: string, values: unknown[] = []) => ({
    sql,
    values,
    bind: (...more: unknown[]) => statement(sql, more),
    run: () => answer([sql, values]),
    all: () => answer([sql, values]),
    first: () => answer([sql, values]),
    raw: () => answer([sql, values]),
  });
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: (list: { sql: string; values: unknown[] }[]) =>
      answer(list.map(({ sql, values }) => [sql, values])),
    withSession: () => db,
  };
  return { db: patientD1(db), asked };
}

test('a statement waits while the database is locked', async () => {
  for (const how of ['run', 'all', 'first', 'raw'] as const) {
    const { db, asked } = stub(2);
    await db.prepare('UPDATE t SET a = ?').bind(1)[how]();
    assert.equal(asked.length, 3, how);
    assert.deepEqual(asked[2], ['UPDATE t SET a = ?', [1]]);
  }
});

test('a batch waits too, with the statements D1 made, in a session as well', async () => {
  const { db, asked } = stub(1);
  const session = db.withSession('first-primary');
  await session.batch([session.prepare('A').bind(1), session.prepare('B')]);
  assert.equal(asked.length, 2);
  assert.deepEqual(asked[1], [
    ['A', [1]],
    ['B', []],
  ]);
});

test('any other error is let through at once', async () => {
  const { db, asked } = stub(1, 'D1_ERROR: UNIQUE constraint failed: t.a');
  await assert.rejects(db.prepare('INSERT').run(), /UNIQUE/);
  assert.equal(asked.length, 1);
});
