// The nightly database backup's check and its script (#560). Run with
// `npm test`. The script runs here for real, with a stand-in for Wrangler
// first in the PATH and folders in place of the bucket.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import {
  backupProblems,
  GONE_TABLES,
  NEEDED_TABLES,
  sizeLinePassed,
  summarizeExport,
} from './backup-check.ts';

const needs = ['sites', 'pages', 'blocks'];
const rules = { needs, notEmpty: ['sites'] };

/** An export like `wrangler d1 export` writes, one statement a line. */
function dump(
  sites: number,
  { blocks = 3, tables = needs }: { blocks?: number; tables?: string[] } = {}
): string {
  const lines = [
    'PRAGMA defer_foreign_keys=TRUE;',
    ...tables.map((table, i) =>
      [
        `CREATE TABLE ${table} (id TEXT PRIMARY KEY, handle TEXT);`,
        `CREATE TABLE IF NOT EXISTS "${table}" (id TEXT PRIMARY KEY);`,
        `CREATE TABLE \`${table}\` (id TEXT PRIMARY KEY);`,
      ].at(i % 3)
    ),
    "INSERT INTO pages VALUES('p1');",
  ];
  for (let i = 0; i < sites; i++)
    lines.push(`INSERT INTO "sites" VALUES('s${i}','h${i}');`);
  for (let i = 0; i < blocks; i++)
    lines.push(`INSERT INTO \`blocks\` VALUES('b${i}');`);
  return lines.join('\n');
}

const problems = (
  now: string,
  before?: string,
  more: { gone?: readonly string[] } = {}
) =>
  backupProblems(
    summarizeExport(now),
    before === undefined ? null : summarizeExport(before),
    { ...rules, ...more }
  );

test('an export is read table by table', () => {
  const summary = summarizeExport(dump(2));
  assert.deepEqual(summary.tables, ['sites', 'pages', 'blocks']);
  assert.deepEqual(summary.rows, { pages: 1, sites: 2, blocks: 3 });
  assert.ok(summary.bytes > 0);
});

test('a whole database passes', () => {
  assert.deepEqual(problems(dump(12)), []);
  assert.deepEqual(problems(dump(12), dump(11)), []);
});

test('an empty or partial export is refused', () => {
  assert.deepEqual(problems(''), [
    'The export is empty.',
    'The export has no sites table.',
    'The export has no pages table.',
    'The export has no blocks table.',
    'The sites table is empty.',
  ]);
  assert.deepEqual(problems(dump(0)), ['The sites table is empty.']);
});

test('a table that lost more than half its rows overnight is flagged', () => {
  assert.deepEqual(problems(dump(4), dump(20)), [
    'sites went from 20 rows to 4 since the last backup.',
  ]);
  // Small tables move a lot and aren't flagged.
  assert.deepEqual(
    problems(dump(12, { blocks: 1 }), dump(12, { blocks: 4 })),
    []
  );
});

test('a table dropped on purpose is never compared with last night', () => {
  const before = dump(12, { blocks: 40 });
  assert.equal(problems(dump(12, { blocks: 0 }), before).length, 1);
  assert.deepEqual(
    problems(dump(12, { blocks: 0 }), before, { gone: ['blocks'] }),
    []
  );
  assert.deepEqual(GONE_TABLES, []);
});

test('every table a backup must hold is made by a migration', () => {
  const made = readdirSync('migrations')
    .map((name) => readFileSync(join('migrations', name), 'utf8'))
    .join('\n');
  for (const table of NEEDED_TABLES)
    assert.match(
      made,
      new RegExp(`^CREATE TABLE (IF NOT EXISTS )?${table}\\b`, 'm')
    );
});

test('the size check names the highest line a database passed', () => {
  assert.equal(sizeLinePassed(1_999_999_999), null);
  assert.equal(sizeLinePassed(2_000_000_000), '2 GB');
  assert.equal(sizeLinePassed(3_000_000_001), '3 GB');
});

// The script itself.

const dir = mkdtempSync(join(tmpdir(), 'levuche-backup-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));

/** Wrangler's place: exports $EXPORT, and keeps the bucket in a folder. */
const NPX = `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(3);
const file = args.find((a) => /^--(file|output)=/.test(a))?.split('=')[1];
const said = args.join(' ');
if (process.env.FAIL && said.includes(process.env.FAIL)) {
  console.log('secret 4711 rows on stdout');
  console.error('secret 4711 rows on stderr [code: 10000]');
  process.exit(1);
}
if (args[0] === 'd1') fs.copyFileSync(process.env.EXPORT, file);
else {
  const object = path.join(process.env.BUCKETS, args[3]);
  if (args[2] === 'get') {
    if (!fs.existsSync(object)) {
      console.error('The specified key does not exist.');
      process.exit(1);
    }
    fs.copyFileSync(object, file);
  } else {
    if (!fs.existsSync(path.join(process.env.BUCKETS, args[3].split('/')[0]))) {
      console.error('The specified bucket does not exist.');
      process.exit(1);
    }
    fs.mkdirSync(path.dirname(object), { recursive: true });
    fs.copyFileSync(file, object);
  }
}
`;
const bin = join(dir, 'bin');
mkdirSync(bin);
writeFileSync(join(bin, 'npx'), NPX, { mode: 0o755 });

function world(name: string) {
  const buckets = join(dir, name);
  const kept = join(buckets, 'private', 'dev');
  mkdirSync(kept, { recursive: true });
  return {
    kept,
    files: () => readdirSync(kept).sort(),
    run(sql: string, env: Record<string, string> = {}) {
      const file = join(dir, `${name}.sql`);
      writeFileSync(file, sql);
      const ran = spawnSync(
        process.execPath,
        [resolve('scripts/backup-database.mjs'), 'dev'],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            NODE_NO_WARNINGS: '1',
            PATH: `${bin}${delimiter}${process.env.PATH}`,
            BACKUP_BUCKET: 'private',
            BUCKETS: buckets,
            EXPORT: file,
            ...env,
          },
        }
      );
      return { status: ran.status, log: ran.stdout + ran.stderr };
    },
  };
}
const whole = (sites: number) =>
  dump(sites, { tables: [...NEEDED_TABLES, 'pages', 'blocks'] });

test('a good backup is kept, and the public log only says so', () => {
  const { run, files, kept } = world('good');
  const { status, log } = run(whole(12));
  assert.equal(status, 0, log);
  assert.equal(log, 'dev: saved, checks passed\n');
  const [copy, latest] = files();
  assert.match(copy, /\.sql\.gz$/);
  assert.equal(latest, 'latest.json');
  assert.equal(
    gunzipSync(readFileSync(join(kept, copy))).toString(),
    whole(12)
  );
  const summary = JSON.parse(readFileSync(join(kept, latest), 'utf8'));
  assert.equal(summary.key, `dev/${copy}`);
  assert.equal(summary.summary.rows.sites, 12);
});

test('a backup that lost rows is red, and only the bucket says how many', () => {
  const { run, files, kept } = world('lost');
  run(whole(40));
  const latest = readFileSync(join(kept, 'latest.json'), 'utf8');
  const { status, log } = run(whole(4));
  assert.equal(status, 1);
  assert.match(
    log,
    /^::error::dev: check failed, see latest\.json and dev\/[\dTZ-]+\.problems\.json in the bucket\n$/
  );
  assert.doesNotMatch(log, /sites|rows/);
  // The copy is kept, and last night's stays the one to compare with.
  assert.equal(files().length, 4);
  assert.equal(readFileSync(join(kept, 'latest.json'), 'utf8'), latest);
  const found = files().find((name) => name.endsWith('.problems.json'));
  assert.deepEqual(
    JSON.parse(readFileSync(join(kept, found ?? ''), 'utf8')).problems,
    ['sites went from 40 rows to 4 since the last backup.']
  );
});

test('a missing table is red', () => {
  const { run } = world('partial');
  const { status, log } = run(dump(12));
  assert.equal(status, 1);
  assert.match(log, /check failed/);
});

test('a backup that saved nothing is red', () => {
  const none = world('no-bucket').run(whole(12), { BACKUP_BUCKET: ' ' });
  assert.equal(none.status, 1);
  assert.match(none.log, /^::error::.*BACKUP_BUCKET/);
  const wrong = world('wrong-bucket').run(whole(12), {
    BACKUP_BUCKET: 'elsewhere',
  });
  assert.equal(wrong.status, 1);
  assert.match(wrong.log, /^::error::dev: couldn't save the copy/);
});

test('a step that breaks is named, and what Wrangler said is not repeated', () => {
  const { run, files } = world('broken');
  const failed = run(whole(12), { FAIL: 'd1 export' });
  assert.equal(failed.status, 1);
  assert.equal(
    failed.log,
    "::error::dev: couldn't export the database (Cloudflare code 10000)\n"
  );
  assert.deepEqual(files(), []);
  // Last night's summary is there but can't be read: the copy is saved, and
  // nobody is told that the comparison was made.
  run(whole(12));
  const blind = run(whole(12), { FAIL: 'object get' });
  assert.equal(blind.status, 1);
  assert.match(blind.log, /check failed/);
  assert.doesNotMatch(blind.log, /4711/);
});

// The Sunday look at the size.

function sizeRun(answer: unknown, status = 200) {
  const fake = join(dir, 'fetch.mjs');
  writeFileSync(
    fake,
    `globalThis.fetch = async (url, init) => {
      if (!/^https:\\/\\/api\\.cloudflare\\.com\\/client\\/v4\\/accounts\\/acc\\/d1\\/database\\/[\\w-]+$/.test(url)) throw new Error('wrong address');
      if (init.headers.authorization !== 'Bearer key') throw new Error('no key');
      return Response.json(${JSON.stringify(answer)}, { status: ${status} });
    };`
  );
  const output = join(dir, 'output.txt');
  rmSync(output, { force: true });
  const ran = spawnSync(
    process.execPath,
    ['--import', fake, resolve('scripts/database-size.mjs')],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_NO_WARNINGS: '1',
        CLOUDFLARE_ACCOUNT_ID: 'acc',
        CLOUDFLARE_API_TOKEN: 'key',
        GITHUB_OUTPUT: output,
      },
    }
  );
  return {
    status: ran.status,
    log: ran.stdout,
    output: existsSync(output) ? readFileSync(output, 'utf8') : '',
  };
}

test('a small database says nothing but that it was read', () => {
  const { status, log, output } = sizeRun({
    result: { file_size: 14_600_123 },
  });
  assert.equal(status, 0, log);
  assert.equal(log, 'levuche-app: size read, below every line\n');
  assert.equal(output, '');
});

test('past a line only the line is named, never the size', () => {
  const { status, log, output } = sizeRun({
    result: { file_size: 2_345_678_901 },
  });
  assert.equal(status, 0, log);
  assert.equal(output, 'passed=2 GB\n');
  assert.doesNotMatch(log, /345|2\.3/);
});

test('a size that could not be read is red', () => {
  assert.equal(sizeRun({ errors: [] }, 403).status, 1);
  assert.equal(sizeRun({ result: {} }).status, 1);
});

// What the workflow does with it.

const workflow = readFileSync('.github/workflows/backup.yml', 'utf8');

/** Runs the report job's own script, with a stand-in for GitHub. */
function report(env: Record<string, string>, open: string[] = []) {
  const script = /run: \|\n((?: {10}.*\n|\n)+)(?![\s\S]*run: \|)/.exec(
    workflow
  )?.[1];
  assert.ok(script);
  const calls = join(dir, 'calls.txt');
  rmSync(calls, { force: true });
  writeFileSync(
    join(bin, 'gh'),
    `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes('GET')) {
  const open = JSON.parse(process.env.OPEN);
  const title = process.env.title ?? '';
  const at = open.indexOf(title);
  if (at >= 0) console.log(at + 1);
} else require('node:fs').appendFileSync(process.env.CALLS, JSON.stringify(args) + '\\n');
`,
    { mode: 0o755 }
  );
  const ran = spawnSync(
    'bash',
    ['-e', '-o', 'pipefail', '-c', script.replace(/^ {10}/gm, '')],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${delimiter}${process.env.PATH}`,
        GITHUB_REPOSITORY: 'o/r',
        RUN: 'https://example.com/run',
        BACKUP: 'success',
        SIZE: 'success',
        PASSED: '',
        OPEN: JSON.stringify(open),
        CALLS: calls,
        ...env,
      },
    }
  );
  assert.equal(ran.status, 0, ran.stderr);
  return existsSync(calls)
    ? readFileSync(calls, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as string[])
    : [];
}

test('a failed backup opens one issue, and the next one adds a comment', () => {
  assert.deepEqual(report({ BACKUP: 'failure' }), [
    [
      'api',
      'repos/o/r/issues',
      '-f',
      'title=Database backup failed',
      '-f',
      'body=https://example.com/run',
      '-f',
      'labels[]=ops',
    ],
  ]);
  assert.deepEqual(report({ BACKUP: 'failure' }, ['Database backup failed']), [
    [
      'api',
      'repos/o/r/issues/1/comments',
      '-f',
      'body=Again: https://example.com/run',
    ],
  ]);
  // A run that hit its time limit reads "cancelled".
  assert.equal(report({ BACKUP: 'cancelled' }).length, 1);
  assert.deepEqual(report({}), []);
});

test('the size has an issue of its own, which names the line alone', () => {
  const [grown] = report({ BACKUP: 'skipped', PASSED: '2 GB' });
  assert.ok(grown.includes('title=The database passed a size line'));
  assert.match(grown.join(' '), /levuche-app is past 2 GB/);
  const [unread] = report({ BACKUP: 'skipped', SIZE: 'failure' });
  assert.ok(unread.includes('title=Database size check failed'));
});

test('only the report job may write issues, and it gets no Cloudflare key', () => {
  const [before, job] = workflow.split(/^ {2}report:$/m);
  assert.doesNotMatch(before, /issues: write/);
  assert.match(job, /issues: write/);
  assert.doesNotMatch(job, /CLOUDFLARE|secrets\./);
});
