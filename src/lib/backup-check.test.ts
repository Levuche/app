// The nightly database backup's check (#560). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backupProblems, summarizeExport } from './backup-check.ts';

/** An export like `wrangler d1 export` writes, one statement a line. */
function dump(sites: number, blocks = 3): string {
  const lines = [
    'PRAGMA defer_foreign_keys=TRUE;',
    'CREATE TABLE sites (id TEXT PRIMARY KEY, handle TEXT);',
    'CREATE TABLE IF NOT EXISTS "pages" (id TEXT PRIMARY KEY);',
    'CREATE TABLE `blocks` (id TEXT PRIMARY KEY);',
    "INSERT INTO pages VALUES('p1');",
  ];
  for (let i = 0; i < sites; i++)
    lines.push(`INSERT INTO "sites" VALUES('s${i}','h${i}');`);
  for (let i = 0; i < blocks; i++)
    lines.push(`INSERT INTO \`blocks\` VALUES('b${i}');`);
  return lines.join('\n');
}

test('an export is read table by table', () => {
  const summary = summarizeExport(dump(2));
  assert.deepEqual(summary.tables, ['sites', 'pages', 'blocks']);
  assert.deepEqual(summary.rows, { pages: 1, sites: 2, blocks: 3 });
  assert.ok(summary.bytes > 0);
});

test('a whole database passes', () => {
  assert.deepEqual(backupProblems(summarizeExport(dump(12))), []);
  assert.deepEqual(
    backupProblems(summarizeExport(dump(12)), summarizeExport(dump(11))),
    []
  );
});

test('an empty or partial export is refused', () => {
  assert.deepEqual(backupProblems(summarizeExport('')), [
    'The export is empty.',
    'The export has no sites table.',
    'The export has no pages table.',
    'The export has no blocks table.',
    'The export has no sites in it.',
  ]);
  assert.deepEqual(backupProblems(summarizeExport(dump(0))), [
    'The export has no sites in it.',
  ]);
});

test('a table that lost more than half its rows overnight is flagged', () => {
  assert.deepEqual(
    backupProblems(summarizeExport(dump(4)), summarizeExport(dump(20))),
    ['sites went from 20 rows to 4 since the last backup.']
  );
  // Small tables move a lot and aren't flagged.
  assert.deepEqual(
    backupProblems(summarizeExport(dump(12, 1)), summarizeExport(dump(12, 4))),
    []
  );
});
