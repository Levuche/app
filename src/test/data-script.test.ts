// The workflow "Run a data script" and the scripts on its list
// (docs/DATABASE.md, Scripts on a database). They run here for real, on a
// local D1 with every migration, with a stand-in for the private bucket
// (r2-stand-in.mjs). Run with `npm test`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { migratedD1 } from './d1.ts';
import { standInR2 } from './r2.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-data-script-'));
const bin = join(dir, 'bin');
const database = join(dir, 'database');
const buckets = join(dir, 'buckets');
const wrangler = resolve('node_modules/.bin/wrangler');
const workflow = readFileSync('.github/workflows/data-script.yml', 'utf8');

/**
 * Wrangler, held to this machine: the real one on the local D1. What a
 * script asked for is kept, to see what it wrote.
 */
const NPX = `#!/usr/bin/env node
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(3);
fs.appendFileSync(process.env.ASKED, JSON.stringify(args) + '\\n');
if (process.env.FAIL && args.join(' ').includes(process.env.FAIL)) {
  console.error('4711 rows in a table [code: 7500]');
  process.exit(1);
}
const at = args.indexOf('--remote');
if (at < 0) process.exit(3);
args.splice(at, 1, '--local', '--persist-to', process.env.DATABASE);
if (args[2] === 'levuche-app-dev') args[2] = 'levuche-app';
const ran = spawnSync(process.env.WRANGLER, args, { stdio: 'inherit' });
process.exit(ran.status ?? 1);
`;

const sql = (text: string, persistTo = database) => {
  const ran = spawnSync(
    wrangler,
    [
      'd1',
      'execute',
      'levuche-app',
      '--local',
      '--persist-to',
      persistTo,
      `--command=${text}`,
    ],
    { encoding: 'utf8', env: { ...process.env, CI: '1' } }
  );
  assert.equal(ran.status, 0, ran.stdout + ran.stderr);
};

let r2: Awaited<ReturnType<typeof standInR2>>;

before(async () => {
  mkdirSync(join(buckets, 'private'), { recursive: true });
  r2 = await standInR2(dir);
  mkdirSync(bin);
  writeFileSync(join(bin, 'npx'), NPX, { mode: 0o755 });
  migratedD1(database);
  sql(
    "INSERT INTO selling_events (event_id, event, event_at, outcome, received_at) VALUES ('evt_1', 'order.paid', '2026-12-25T00:00:00Z', 'no-site', '2026-12-25T00:00:00Z')"
  );
});
after(() => {
  r2.stop();
  rmSync(dir, { recursive: true, force: true });
});

/** Runs the workflow's own step, as GitHub would. */
function press(inputs: {
  script?: string;
  target?: string;
  options?: string;
  ref?: string;
  env?: Record<string, string>;
}) {
  const step = /- name: Run it[\s\S]*?run: \|\n([\s\S]*)$/.exec(workflow)?.[1];
  assert.ok(step);
  const asked = join(dir, 'asked.txt');
  rmSync(asked, { force: true });
  const ran = spawnSync(
    'bash',
    ['-e', '-o', 'pipefail', '-c', step.replace(/^ {10}/gm, '')],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_NO_WARNINGS: '1',
        PATH: `${bin}${delimiter}${process.env.PATH}`,
        ASKED: asked,
        ...r2.env('buckets'),
        DATABASE: database,
        WRANGLER: wrangler,
        REPORT_BUCKET: 'private',
        SCRIPT: inputs.script ?? 'row-counts',
        TARGET: inputs.target ?? 'dev',
        OPTIONS: inputs.options ?? '--dry-run',
        GITHUB_REF: inputs.ref ?? 'refs/heads/dev',
        ...inputs.env,
      },
    }
  );
  const log = ran.stdout + ran.stderr;
  const key = /scripts\/\S+\.json/.exec(log)?.[0];
  return {
    status: ran.status,
    log,
    asked: existsSync(asked)
      ? readFileSync(asked, 'utf8')
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line) as string[])
      : [],
    report: key
      ? JSON.parse(readFileSync(join(buckets, 'private', key), 'utf8'))
      : null,
  };
}

test('only scripts that exist are on the list', () => {
  const list = /script:[\s\S]*?options:\n((?: +- \S+\n)+)/
    .exec(workflow)?.[1]
    .match(/[\w-]+(?=\n)/g);
  assert.ok(list?.includes('row-counts'));
  for (const name of list ?? []) {
    const source = readFileSync(`scripts/${name}.mjs`, 'utf8');
    assert.match(source, new RegExp(`dataScript\\(\\s*'${name}'`), name);
  }
});

test('with no option a script only reads, and the log holds no count', () => {
  assert.match(workflow, /default: '--dry-run'/);
  const { status, log, asked, report } = press({ options: '' });
  assert.equal(status, 0, log);
  assert.match(
    log,
    /^row-counts: done, the report is scripts\/dev\/[\dTZ-]+-row-counts\.json in the private bucket\n$/
  );
  for (const args of asked.filter(([tool]) => tool === 'd1')) {
    assert.equal(args[2], 'levuche-app-dev');
    const command = args.find((arg) => arg.startsWith('--command='));
    assert.match(command ?? '', /^--command=SELECT /);
  }
  assert.equal(report.target, 'dev');
  assert.equal(report.write, false);
  assert.equal(report.rows.selling_events, 1);
  assert.equal(report.rows.buyer_consents, 0);
});

test('what a migration adds is counted once it is there', () => {
  // A small database of its own, so a later migration changes nothing here.
  const older = join(dir, 'older');
  const env = { DATABASE: older };
  sql(
    'CREATE TABLE sites (id TEXT, seller_ref TEXT); CREATE TABLE tip_messages (order_id TEXT)',
    older
  );
  const before = press({ env });
  assert.equal(before.status, 0, before.log);
  assert.equal(before.report.rows.tip_messages, 0);
  assert.equal(before.report.rows.selling_events, null);
  assert.equal(before.report.sellersThatDisagree, null);
  assert.equal(before.report.withoutSeller, null);
  sql(
    "CREATE TABLE site_sellers (site_id TEXT, seller_id TEXT, to_at TEXT); INSERT INTO site_sellers VALUES ('nobody', 'sel_1', NULL); ALTER TABLE tip_messages ADD COLUMN seller_id TEXT; INSERT INTO tip_messages VALUES ('o1', NULL)",
    older
  );
  const { report } = press({ env });
  assert.equal(report.sellersThatDisagree, 1);
  assert.deepEqual(report.withoutSeller, { tip_messages: 1 });
});

test('nothing typed as an option can become a command', () => {
  for (const options of [
    '; rm -rf x',
    '$(id)',
    '`id`',
    '--write\nid',
    '--dry-run & id',
    '../x',
  ]) {
    const { status, log, asked } = press({ options });
    assert.equal(status, 1, options);
    assert.match(log, /Only words and dashes/);
    assert.deepEqual(asked, []);
  }
});

test('an option a script does not have is refused before it reads', () => {
  for (const options of ['--drop', 'word', '--dry-run --write']) {
    const { status, log, asked } = press({ options });
    assert.equal(status, 1, options);
    assert.match(log, /^::error::row-counts: /);
    assert.deepEqual(asked, []);
  }
});

test('production runs from main only', () => {
  const branch = press({ target: 'production', ref: 'refs/heads/feature/x' });
  assert.equal(branch.status, 1);
  assert.match(branch.log, /Production runs from main only/);
  assert.deepEqual(branch.asked, []);
  // Stopped at its first question, which is enough to see whom it asked.
  const main = press({
    target: 'production',
    ref: 'refs/heads/main',
    env: { FAIL: 'sqlite_master' },
  });
  assert.doesNotMatch(main.log, /main only/);
  assert.equal(main.asked[0][2], 'levuche-app');
});

test('a run without a report is red, and a failed one repeats no words', () => {
  const none = press({ env: { REPORT_BUCKET: '' } });
  assert.equal(none.status, 1);
  assert.deepEqual(none.asked, []);
  const refused = press({ env: { R2_ITEMS_KEY_ID: 'another' } });
  assert.equal(refused.status, 1);
  assert.equal(
    refused.log,
    "::error::row-counts: couldn't save the report: R2 said 403 AccessDenied\n"
  );
  const failed = press({ env: { FAIL: 'COUNT(*)' } });
  assert.equal(failed.status, 1);
  assert.equal(
    failed.log,
    "::error::row-counts: couldn't count the rows (Cloudflare code 7500)\n"
  );
});

test('two runs on one database wait for each other', () => {
  assert.match(
    workflow,
    /concurrency:\n {2}group: data-script-\$\{\{ inputs\.target \}\}\n {2}cancel-in-progress: false\n {2}queue: max\n/
  );
});
