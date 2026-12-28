// The workflow "Run a data script" and the scripts on its list
// (docs/DATABASE.md, Scripts on a database). They run here for real, on a
// local D1 with every migration, with a stand-in for the private bucket
// (r2-stand-in.mjs). Run with `npm test`.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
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

const sql = (text: string, persistTo = database, more: string[] = []) => {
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
      ...more,
    ],
    { encoding: 'utf8', env: { ...process.env, CI: '1' } }
  );
  assert.equal(ran.status, 0, ran.stdout + ran.stderr);
  return ran.stdout;
};

/**
 * Buildbase's server API for `fill-sellers`: a process of its own, since a
 * run is waited for. It answers from a file, two sellers and two orders to a
 * page, and refuses any key but the test's.
 */
const BUILDBASE = `const fs = require('node:fs');
const server = require('node:http').createServer((request, response) => {
  const url = new URL(request.url, 'http://x');
  const say = (status, body) => {
    response.writeHead(status, { connection: 'close' });
    response.end(JSON.stringify(body));
  };
  if (request.method !== 'GET') return say(405, {});
  if (request.headers.authorization !== 'Bearer org-dev:test') return say(403, {});
  const { sellers, orders } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  if (url.pathname === '/api/v1/server/commerce/sellers') {
    const after = url.searchParams.get('after');
    const from = after ? sellers.findIndex((one) => one.id === after) + 1 : 0;
    const docs = sellers.slice(from, from + 2);
    return say(200, { docs, next: sellers[from + 2] ? docs.at(-1).id : null });
  }
  if (url.pathname !== '/api/v1/server/commerce/orders') return say(404, {});
  const page = Number(url.searchParams.get('page'));
  const mine = orders.filter(
    (one) =>
      one.seller.subject.id === url.searchParams.get('sellerId') &&
      one.checkout === url.searchParams.get('checkout')
  );
  say(200, {
    docs: mine.slice(page * 2 - 2, page * 2),
    totalPages: Math.ceil(mine.length / 2) || 1,
  });
});
server.listen(0, '127.0.0.1', () =>
  console.log('http://127.0.0.1:' + server.address().port)
);
`;
const buildbaseHolds = join(dir, 'buildbase.json');
let buildbase: { url: string; stop: () => void };

async function standInBuildbase() {
  const file = join(dir, 'buildbase.cjs');
  writeFileSync(file, BUILDBASE);
  const child = spawn(process.execPath, [file, buildbaseHolds], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [said] = (await once(child.stdout, 'data')) as [Buffer];
  return { url: said.toString().trim(), stop: () => void child.kill() };
}

let r2: Awaited<ReturnType<typeof standInR2>>;

before(async () => {
  mkdirSync(join(buckets, 'private'), { recursive: true });
  r2 = await standInR2(dir);
  buildbase = await standInBuildbase();
  mkdirSync(bin);
  writeFileSync(join(bin, 'npx'), NPX, { mode: 0o755 });
  migratedD1(database);
  sql(
    "INSERT INTO selling_events (event_id, event, event_at, outcome, received_at) VALUES ('evt_1', 'order.paid', '2026-12-25T00:00:00Z', 'no-site', '2026-12-25T00:00:00Z')"
  );
});
after(() => {
  r2.stop();
  buildbase.stop();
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

/** An id as Buildbase writes one. */
const id = (n: number) => n.toString(16).padStart(24, '0');
const seller = (n: number, more = {}) => ({
  id: id(100 + n),
  workspaceId: id(n),
  status: 'active',
  firstActiveAt: '2026-12-10T06:54:52.944Z',
  ...more,
});
const order = (n: number, paidAt: string | null, more = {}) => ({
  checkout: 'complete',
  seller: { subject: { type: 'workspace', id: id(n) } },
  createdAt: '2026-12-09T00:00:00.000Z',
  paidAt,
  ...more,
});

test('pages that sold before are given their seller and their first day', () => {
  const pages = join(dir, 'pages');
  cpSync(database, pages, { recursive: true });
  const site = (n: number, columns = '', values = '') =>
    `INSERT INTO sites (id, workspace_id${columns}) VALUES ('site-${n}', '${id(n)}'${values});`;
  const KEPT = "'2026-12-26T04:49:55.000Z'";
  sql(
    [
      site(1),
      site(2),
      // Its day is kept already, a later one than Buildbase's: it never moves.
      site(3, ', seller_ref, first_order_at', `, '${id(103)}', ${KEPT}`),
      `INSERT INTO site_sellers (seller_id, site_id, from_at) VALUES ('${id(103)}', 'site-3', ${KEPT});`,
      // Another seller stands here, so a person has to look.
      site(4, ', seller_ref', ", 'another'"),
      // Deleted by its owner after it sold: it stays deleted.
      site(5, ', status, deleted_at', `, 'deleted', ${KEPT}`),
      // Emptied for good before anyone knew.
      site(6, ', status, purged_at', `, 'deleted', ${KEPT}`),
      // Its seller closed: it sells nowhere, but it did sell.
      site(7),
    ].join(' '),
    pages
  );
  writeFileSync(
    buildbaseHolds,
    JSON.stringify({
      sellers: [
        seller(1),
        // Started selling and never sold.
        seller(2, { status: 'onboarding', firstActiveAt: null }),
        seller(3),
        seller(4),
        seller(5),
        seller(6),
        seller(7, { status: 'closed' }),
        // No page has this workspace.
        seller(8),
      ],
      orders: [
        // Newest checkout first, as Buildbase lists them: the first one paid
        // is neither the first nor the last of the list.
        order(1, '2026-12-10T15:10:13.297Z'),
        order(1, '2026-12-10T12:22:36.645Z'),
        order(1, '2026-12-10T10:07:22.081Z', { paymentStatus: 'refunded' }),
        order(1, '2026-12-10T13:00:00.000Z'),
        // Never paid, so it isn't a sale.
        order(2, null, { checkout: 'expired' }),
        order(3, '2026-12-15T06:50:52.778Z'),
        order(5, '2026-12-11T00:00:00.000Z'),
        order(6, '2026-12-11T00:00:00.000Z'),
        order(7, '2026-12-12T00:00:00.000Z'),
      ],
    })
  );
  const env = {
    DATABASE: pages,
    BUILDBASE_SERVER_URL: buildbase.url,
    BUILDBASE_SCRIPTS_TOKEN: 'org-dev:test',
  };
  const state = () =>
    JSON.parse(
      sql(
        `SELECT s.id, s.status, s.seller_ref AS seller, s.first_order_at AS first,
         x.seller_id AS current, x.from_at AS since FROM sites s
         LEFT JOIN site_sellers x ON x.site_id = s.id AND x.to_at IS NULL ORDER BY s.id`,
        pages,
        ['--json']
      )
    )[0].results;
  const before = state();

  const dry = press({ script: 'fill-sellers', options: '', env });
  assert.equal(dry.status, 0, dry.log);
  // The log is public: the name of the report and nothing it holds.
  assert.match(
    dry.log,
    /^fill-sellers: done, the report is \S+ in the private bucket\n$/
  );
  for (const args of dry.asked.filter(([tool]) => tool === 'd1'))
    assert.match(
      args.find((arg) => arg.startsWith('--command=')) ?? '',
      /^--command=SELECT /
    );
  assert.deepEqual(state(), before);
  assert.equal(dry.report.write, false);
  assert.equal(dry.report.sellers, 8);
  assert.deepEqual(
    dry.report.seller.map((one: { site: string }) => one.site),
    ['site-1', 'site-2', 'site-5']
  );
  assert.deepEqual(dry.report.firstOrder, [
    { site: 'site-1', at: '2026-12-10T10:07:22.081Z', page: 'unpublished' },
    { site: 'site-5', at: '2026-12-11T00:00:00.000Z', page: 'deleted' },
    { site: 'site-7', at: '2026-12-12T00:00:00.000Z', page: 'unpublished' },
  ]);
  assert.deepEqual(dry.report.withoutPage, [id(108)]);
  assert.deepEqual(dry.report.emptied, [{ site: 'site-6', seller: id(106) }]);
  assert.deepEqual(dry.report.otherSeller, [
    { site: 'site-4', seller: id(104) },
  ]);

  const written = press({ script: 'fill-sellers', options: '--write', env });
  assert.equal(written.status, 0, written.log);
  assert.deepEqual(written.report.notKept, []);
  const after = state();
  assert.deepEqual(after[0], {
    id: 'site-1',
    status: 'unpublished',
    seller: id(101),
    first: '2026-12-10T10:07:22.081Z',
    current: id(101),
    since: '2026-12-10T06:54:52.944Z',
  });
  assert.equal(after[1].seller, id(102));
  assert.equal(after[1].first, null);
  assert.deepEqual(after[2], before[2]);
  assert.deepEqual(after[3], before[3]);
  assert.equal(after[4].status, 'deleted');
  assert.equal(after[4].first, '2026-12-11T00:00:00.000Z');
  assert.deepEqual(after[5], before[5]);
  assert.equal(after[6].seller, null);
  assert.equal(after[6].first, '2026-12-12T00:00:00.000Z');

  // Again: nothing is left to do, and nothing moves.
  const again = press({ script: 'fill-sellers', options: '--write', env });
  assert.equal(again.status, 0, again.log);
  assert.deepEqual([again.report.seller, again.report.firstOrder], [[], []]);
  assert.deepEqual(state(), after);
});

test('a fill writes nothing when Buildbase refuses or is down', () => {
  const env = {
    BUILDBASE_SERVER_URL: buildbase.url,
    BUILDBASE_SCRIPTS_TOKEN: 'org-dev:test',
  };
  for (const [change, why] of [
    [
      { BUILDBASE_SCRIPTS_TOKEN: 'org-dev:other' },
      "couldn't read the sellers: Buildbase said 403",
    ],
    [
      { BUILDBASE_SERVER_URL: 'http://127.0.0.1:9' },
      "couldn't read the sellers: Buildbase didn't answer",
    ],
    [
      { BUILDBASE_SCRIPTS_TOKEN: '', BUILDBASE_API_TOKEN: '' },
      'there is no key to ask Buildbase with',
    ],
  ] as const) {
    const { status, log, asked } = press({
      script: 'fill-sellers',
      options: '--write',
      env: { ...env, ...change },
    });
    assert.equal(status, 1);
    assert.equal(log, `::error::fill-sellers: ${why}\n`);
    assert.doesNotMatch(JSON.stringify(asked), /INSERT|UPDATE/);
  }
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
