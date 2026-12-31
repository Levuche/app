// The two migrations of courses on a database that is already in use: every
// switch and its log come through as they were (0117 makes both tables
// again). Run with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

test('the switches and who flipped them come through', () => {
  const db = new DatabaseSync(':memory:');
  const files = readdirSync('migrations').sort();
  const mine = files.findIndex((name) => name.startsWith('0116'));
  const apply = (names: string[]) => {
    for (const name of names)
      db.exec(readFileSync(join('migrations', name), 'utf8'));
  };
  apply(files.slice(0, mine));
  db.exec(`
    INSERT INTO sites (id, workspace_id) VALUES ('site-1', 'ws-1');
    UPDATE ops_flags SET value = 1, updated_by = 'staff-1',
      updated_at = '2026-12-26T00:00:00.000Z' WHERE name = 'selling';
    INSERT INTO selling_switches (id, site_id, switch, value, actor, at) VALUES
      ('z', NULL, 'ops_flags.selling', 1, 'staff-1', '2026-12-26T00:00:00.000Z'),
      ('a', 'site-1', 'sites.selling_allowed', 0, 'staff-2', '2026-12-26T00:00:00.000Z');`);
  const flags = () => db.prepare('SELECT * FROM ops_flags ORDER BY name').all();
  const log = () =>
    db.prepare('SELECT * FROM selling_switches ORDER BY rowid').all();
  const [flagsWere, logWas] = [flags(), log()];
  apply(files.slice(mine, mine + 2));

  assert.deepEqual(log(), logWas);
  const [courses, ...others] = flags();
  assert.deepEqual([courses.name, courses.value], ['courses', 0]);
  assert.deepEqual(others, flagsWere);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);

  // What they refused, they still refuse.
  for (const sql of [
    "UPDATE selling_switches SET value = 0 WHERE id = 'z'",
    "DELETE FROM selling_switches WHERE id = 'z'",
    "INSERT INTO selling_switches (id, switch, value, actor) VALUES ('b', 'sites.selling_allowed', 1, 'x')",
    "INSERT INTO selling_switches (id, site_id, switch, value, actor) VALUES ('b', 'site-1', 'ops_flags.selling', 1, 'x')",
    "INSERT INTO selling_switches (id, switch, value, actor) VALUES ('b', 'something', 1, 'x')",
    "INSERT INTO ops_flags (name, value) VALUES ('Not a name', 1)",
    "UPDATE ops_flags SET value = 2 WHERE name = 'courses'",
  ])
    assert.throws(() => db.exec(sql), /insert-only|CHECK/, sql);
  db.exec(
    "INSERT INTO selling_switches (id, switch, value, actor) VALUES ('b', 'ops_flags.courses', 1, 'x')"
  );
  db.close();
});
