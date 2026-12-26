// The terms archive's script (#1550): scripts/archive-legal.mjs, run as the
// deploy and the workflow "Run a data script" run it, on a local D1 with
// every migration, Wrangler's own R2 binding kept on this machine in place
// of the bucket, and a server of our own in place of Buildbase and GitHub.
// What it decides is tested without either: scripts/archive-terms.ts. Run
// with `npm test`.
//
// What each Done-when line of the issue is held to here:
// - a deploy keeps every listed version first, and stops when it can't
//   ("a deploy keeps…", "a deploy stops…");
// - one run keeps every version there has been, and each hash a record
//   keeps opens or is on the owner's list ("one run by hand…");
// - nothing deletes there, and no creator's policy is kept
//   (src/lib/text-archive.test.ts, and "a creator's policy…" below).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import {
  archiveTexts,
  blocking,
  type Candidate,
  DRAFT_REFS,
  fromRecords,
  listedTexts,
  lockKeepsForever,
  LOST_TEXTS,
  RECORD_QUERIES,
  type Wanted,
  websiteDrafts,
} from '../../scripts/archive-terms.ts';
import { BOX_TEXTS } from '../lib/selling/consent-texts.ts';
import { legalTextHash } from '../lib/selling/seller-terms-text.ts';
import { type ArchiveBucket, openText } from '../lib/text-archive.ts';
import { migratedD1 } from './d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-archive-legal-'));
const bin = join(dir, 'bin');
const database = join(dir, 'database');
const buckets = join(dir, 'buckets');
const archive = join(dir, 'archive');
const wrangler = resolve('node_modules/.bin/wrangler');

/** Wrangler for the D1 and the report, held to this machine. */
const NPX = `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(3);
if (args[0] === 'r2') {
  const object = path.join(process.env.BUCKETS, args[3]);
  fs.mkdirSync(path.dirname(object), { recursive: true });
  fs.copyFileSync(args.find((a) => a.startsWith('--file=')).slice(7), object);
} else {
  const at = args.indexOf('--remote');
  if (at < 0) process.exit(3);
  args.splice(at, 1, '--local', '--persist-to', process.env.DATABASE);
  if (args[2] === 'levuche-app-dev') args[2] = 'levuche-app';
  const ran = spawnSync(process.env.WRANGLER, args, { stdio: 'inherit' });
  process.exit(ran.status ?? 1);
}
`;

const sql = (text: string) => {
  const ran = spawnSync(
    wrangler,
    [
      'd1',
      'execute',
      'levuche-app',
      '--local',
      '--persist-to',
      database,
      `--command=${text}`,
    ],
    { encoding: 'utf8', env: { ...process.env, CI: '1' } }
  );
  assert.equal(ran.status, 0, ran.stdout + ran.stderr);
};

// What the stand-ins publish: made-up texts, so their hashes are ours.
const SELLER_BODY = 'Made-up Seller terms for a test.\n\n- Line one.';
const PRIVACY_BODY = 'A made-up privacy page, drafted once.';
const OLD_PRIVACY_COMMIT = 'a'.repeat(40);
const FEE_TEXT = '{"percentBps":500,"fixed":[],"minimum":[],"maximum":[]}';
const UNKNOWN = 'e'.repeat(64);
const UNKNOWN_BUYING = 'c'.repeat(64);
const POLICY = 'd'.repeat(64);
let SELLER_HASH = '';
let PRIVACY_HASH = '';
let FEE_HASH = '';
let server: Server;
let origin = '';

before(async () => {
  SELLER_HASH = await legalTextHash(SELLER_BODY);
  PRIVACY_HASH = await legalTextHash(PRIVACY_BODY);
  FEE_HASH = await legalTextHash(FEE_TEXT);
  server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://x');
    const send = (status: number, body: string) => {
      response.writeHead(status, { connection: 'close' });
      response.end(body);
    };
    if (url.pathname === '/api/docs/path')
      return url.searchParams.get('path') === 'legal/seller-terms'
        ? send(
            200,
            JSON.stringify({
              success: true,
              data: { content: `---\nversion: t-9\n---\n${SELLER_BODY}\n` },
            })
          )
        : send(404, '{}');
    if (url.pathname === '/raw/main/content/legal-versions.json')
      return send(
        200,
        JSON.stringify({
          versions: [
            { slug: 'privacy', version: '0.1', sha256: PRIVACY_HASH },
            { slug: 'privacy', version: '0.0', sha256: 'b'.repeat(64) },
          ],
        })
      );
    if (
      url.pathname ===
      `/raw/${OLD_PRIVACY_COMMIT}/content/legal-drafts/privacy.md`
    )
      return send(200, `---\nversion: 0.1\n---\n\n${PRIVACY_BODY}\n`);
    // Cloudflare's answer for the bucket's lock rules: one that keeps
    // everything for good, unless the account is `no-lock`.
    if (
      url.pathname ===
        '/cf/accounts/made-up/r2/buckets/levuche-terms-archive-dev/lock' ||
      url.pathname ===
        '/cf/accounts/made-up/r2/buckets/levuche-terms-archive/lock'
    )
      return send(
        200,
        JSON.stringify({
          success: true,
          result: {
            rules: [
              {
                id: 'keep-forever',
                enabled: true,
                prefix: '',
                condition: { type: 'Indefinite' },
              },
            ],
          },
        })
      );
    if (url.pathname.startsWith('/cf/accounts/no-lock/'))
      return send(
        200,
        JSON.stringify({ success: true, result: { rules: [] } })
      );
    if (url.pathname === '/github/commits')
      return send(200, JSON.stringify([{ sha: OLD_PRIVACY_COMMIT }]));
    send(404, 'not here');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  mkdirSync(bin);
  writeFileSync(join(bin, 'npx'), NPX, { mode: 0o755 });
  migratedD1(database);
  sql(
    [
      "INSERT INTO sites (id, workspace_id) VALUES ('site-1', 'ws-1')",
      `INSERT INTO consents (id, site_id, user_id, kind, doc_slug, version, text_hash, via, fee_rule_hash, fee_rule) VALUES ('c1', 'site-1', 'u1', 'seller-terms', 'seller-terms', 't-9', '${SELLER_HASH}', 'dashboard', '${FEE_HASH}', '${FEE_TEXT}')`,
      `INSERT INTO consents (id, site_id, user_id, kind, doc_slug, version, text_hash, via) VALUES ('c2', 'site-1', 'u1', 'seller-terms', 'seller-terms', 't-0', '${UNKNOWN}', 'dashboard')`,
      `INSERT INTO order_origins (order_id, seller_id, site_id, workspace_id, policies, buyer_terms_version, buyer_terms_hash) VALUES ('o1', 'sel-1', 'site-1', 'ws-1', '[{"kind":"refund","hash":"${POLICY}"}]', 'b-0', '${UNKNOWN_BUYING}')`,
    ].join('; ')
  );
});

after(async () => {
  await new Promise((done) => server.close(done));
  rmSync(dir, { recursive: true, force: true });
});

/**
 * The script, as the deploy or the workflow starts it. Not spawnSync: the
 * stand-in server answers from this process.
 */
function run(
  words: string[],
  extra: Record<string, string> = {},
  target: 'dev' | 'production' = 'dev'
): Promise<{ status: number | null; out: string }> {
  const child = spawn('node', ['scripts/archive-legal.mjs', target, ...words], {
    timeout: 120_000,
    env: {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      BUCKETS: buckets,
      DATABASE: database,
      WRANGLER: wrangler,
      REPORT_BUCKET: 'private-bucket',
      TEXT_ARCHIVE_PERSIST: archive,
      BUILDBASE_SERVER_URL: origin,
      BUILDBASE_SCRIPTS_TOKEN: 'org:made-up',
      WEBSITE_RAW_URL: `${origin}/raw`,
      WEBSITE_API_URL: `${origin}/github`,
      CLOUDFLARE_API_BASE_URL: `${origin}/cf`,
      CLOUDFLARE_ACCOUNT_ID: 'made-up',
      CLOUDFLARE_API_TOKEN: 'made-up',
      ...extra,
    },
  });
  let out = '';
  child.stdout.on('data', (chunk) => (out += chunk));
  child.stderr.on('data', (chunk) => (out += chunk));
  return new Promise((done) =>
    child.on('close', (status) =>
      done({
        status,
        // Node's note on loading a .ts file isn't the script's.
        out: out
          .split('\n')
          .filter(
            (line) =>
              line &&
              !/MODULE_TYPELESS|Reparsing as ES|"type": "module"|trace-warnings/.test(
                line
              )
          )
          .join('\n'),
      })
    )
  );
}

/** The newest report the script left in the private bucket. */
function lastReport() {
  const folder = join(buckets, 'private-bucket', 'scripts', 'dev');
  const name = readdirSync(folder).sort().at(-1)!;
  return JSON.parse(readFileSync(join(folder, name), 'utf8'));
}

/** The archive as a Worker sees it, on this machine. */
async function withArchive<T>(read: (bucket: ArchiveBucket) => Promise<T>) {
  const config = join(dir, 'archive.json');
  writeFileSync(
    config,
    JSON.stringify({
      name: 'archive-check',
      compatibility_date: '2026-11-01',
      r2_buckets: [
        { binding: 'ARCHIVE', bucket_name: 'levuche-terms-archive-dev' },
      ],
    })
  );
  const { getPlatformProxy } = await import('wrangler');
  const proxy = await getPlatformProxy<{ ARCHIVE: ArchiveBucket }>({
    configPath: config,
    persist: { path: archive },
  });
  try {
    return await read(proxy.env.ARCHIVE);
  } finally {
    await proxy.dispose();
  }
}

const names = (list: { slug: string; version: string }[]) =>
  list.map((one) => `${one.slug} ${one.version}`).sort();

test('one run by hand: a dry run writes nothing and says what it would keep', async () => {
  const { status, out } = await run([]);
  assert.equal(status, 0, out);
  assert.match(out, /^archive-legal: done, the report is scripts\/dev\//m);
  const report = lastReport();
  assert.equal(report.write, false);
  assert.deepEqual(report.saved, []);
  assert.ok(report.wouldSave.length > 0);
});

test('one run by hand keeps every version there has been, and each hash a record keeps opens or is on the owner’s list', async () => {
  const { status, out } = await run(['--write']);
  assert.equal(status, 0, out);
  // The log says done and the report's name: no hash, count or text.
  assert.equal(out.trim().split('\n').length, 1, out);
  assert.doesNotMatch(out, /[0-9a-f]{64}|Made-up/);
  const report = lastReport();
  const saved = names(report.saved);
  // A box's words, the published Seller terms a record names, the fee rule
  // a record kept, and a privacy version found in an old draft.
  for (const one of [
    'seller-terms t-9',
    'privacy 0.1',
    `fee-rule ${FEE_HASH}`,
    ...BOX_TEXTS.map((box) => `${box.kind} ${box.version}`),
  ])
    assert.ok(saved.includes(one), one);
  const missing = new Map<string, Wanted>(
    report.missing.map((one: Wanted) => [one.hash, one] as const)
  );
  // The owner's list: with the tables that keep each hash, never a row.
  assert.deepEqual(missing.get(UNKNOWN)?.where, { consents: 1 });
  assert.deepEqual(missing.get(UNKNOWN_BUYING)?.where, { order_origins: 1 });
  assert.equal(missing.get('b'.repeat(64))?.slug, 'privacy');
  // The versions the code lists whose text was found nowhere are there too,
  // the lost ones marked.
  for (const lost of LOST_TEXTS)
    assert.ok(
      report.missing.some(
        (one: Wanted & { lost: boolean }) =>
          one.slug === lost.slug && one.version === lost.version && one.lost
      ),
      `${lost.slug} ${lost.version}`
    );
  // Every hash a record keeps opens from the archive, or is on the list.
  await withArchive(async (bucket) => {
    for (const hash of [SELLER_HASH, FEE_HASH, PRIVACY_HASH]) {
      const kept = await openText(bucket, hash);
      assert.ok(kept, hash);
    }
    const terms = await openText(bucket, SELLER_HASH);
    assert.equal(terms?.text, SELLER_BODY);
    assert.deepEqual(
      { ...terms?.meta, savedAt: undefined },
      {
        kind: 'legal',
        slug: 'seller-terms',
        version: 't-9',
        sha256: SELLER_HASH,
        savedAt: undefined,
      }
    );
  });
});

test('a second run keeps what is there and writes nothing again', async () => {
  const { status, out } = await run(['--write']);
  assert.equal(status, 0, out);
  const report = lastReport();
  assert.deepEqual(report.saved, []);
  assert.ok(names(report.kept).includes('seller-terms t-9'));
});

test('a creator’s policy is never read or kept', () => {
  const report = lastReport();
  const all = [...report.saved, ...report.kept, ...report.missing];
  assert.ok(!all.some((one: Wanted) => one.hash === POLICY));
  for (const one of RECORD_QUERIES) assert.doesNotMatch(one.sql, /policies/);
});

test('a dev deploy goes on, and warns, when a version the code lists has no text anywhere', async () => {
  const { status, out } = await run(['--write', '--deploy']);
  assert.equal(status, 0, out);
  assert.match(
    out,
    /::warning::archive-legal: no text found for .*seller-terms 1\.2.*Dev goes on/
  );
});

test('a production deploy stops, red, when a version the code lists has no text anywhere, and names it', async () => {
  const { status, out } = await run(['--write', '--deploy'], {}, 'production');
  assert.equal(status, 1, out);
  // The listed versions are public; the lost ones don't stop a deploy.
  assert.match(
    out,
    /::error::archive-legal: no text found for .*seller-terms 1\.2/
  );
  for (const lost of LOST_TEXTS)
    assert.doesNotMatch(
      out,
      new RegExp(`${lost.slug} ${lost.version.replace('.', '\\.')}[,(]`)
    );
});

test('nothing is written, and a deploy stops red, while the bucket has no lock rule that keeps every text', async () => {
  const before = lastReport();
  const { status, out } = await run(['--write', '--deploy'], {
    CLOUDFLARE_ACCOUNT_ID: 'no-lock',
  });
  assert.equal(status, 1, out);
  assert.match(out, /::error::archive-legal: .*has no lock rule/);
  // No report, so nothing ran after the check.
  assert.deepEqual(lastReport(), before);
  // Nor without a key to ask with.
  const keyless = await run(['--write'], { CLOUDFLARE_API_TOKEN: '' });
  assert.equal(keyless.status, 1, keyless.out);
  assert.match(keyless.out, /has no lock rule/);
});

test('a deploy stops, red, when the archive can’t be opened', async () => {
  const file = join(dir, 'not-a-folder');
  writeFileSync(file, 'x');
  const { status, out } = await run(['--write', '--deploy'], {
    TEXT_ARCHIVE_PERSIST: join(file, 'below'),
  });
  assert.equal(status, 1, out);
  assert.match(out, /::error::archive-legal: .*terms archive/);
});

test('the workflow lists the script, and the deploy runs it before the database and the Workers', () => {
  const workflow = readFileSync('.github/workflows/data-script.yml', 'utf8');
  assert.match(workflow, /^\s+- archive-legal$/m);
  const deploy = readFileSync('.github/workflows/deploy.yml', 'utf8');
  for (const [job, target] of [
    ['deploy-dev', 'dev'],
    ['deploy', 'production'],
  ]) {
    const steps = deploy.split(`\n  ${job}:\n`)[1].split(/\n {2}\S/)[0];
    const keep = steps.indexOf(
      `scripts/archive-legal.mjs ${target} --write --deploy`
    );
    assert.ok(keep > 0, job);
    assert.ok(keep < steps.indexOf('d1 migrations apply'), job);
    assert.ok(keep < steps.indexOf('opennextjs-cloudflare deploy'), job);
    assert.ok(keep < steps.indexOf('pictures:deploy'), job);
  }
  // The buckets the script writes are the ones the Workers read.
  const config = readFileSync('wrangler.jsonc', 'utf8');
  assert.match(
    config,
    /"TERMS_ARCHIVE", "bucket_name": "levuche-terms-archive"/
  );
  assert.match(config, /"bucket_name": "levuche-terms-archive-dev"/);
});

// What the script decides, without Wrangler.

/** A bucket in memory, with R2's answer to If-None-Match. */
function memoryBucket(): ArchiveBucket & { size: () => number } {
  const objects = new Map<string, string>();
  return {
    size: () => objects.size,
    head: async (key) => (objects.has(key) ? {} : null),
    get: async (key) =>
      objects.has(key) ? { text: async () => objects.get(key)! } : null,
    put: async (key, value) => {
      if (objects.has(key)) return null;
      objects.set(key, value);
      return {};
    },
  };
}

test('a deploy keeps every version the code lists, and goes on once all are kept', async () => {
  const one = 'Version one, made up.';
  const two = 'Version two, made up.';
  const lists = {
    seller: [
      { version: 'x-1', textHash: await legalTextHash(one) },
      { version: 'x-2', textHash: await legalTextHash(two) },
    ],
    buying: [],
    fans: [],
  };
  const wanted = await listedTexts(lists);
  const candidates: Candidate[] = [
    // Published now in Buildbase, and a draft of the next on levuche.com.
    {
      kind: 'legal',
      slug: 'seller-terms',
      version: 'x-1',
      text: one,
      hash: '',
      from: 'buildbase',
    },
    {
      kind: 'legal',
      slug: 'seller-terms',
      version: 'x-2',
      text: `\n${two}\n`,
      hash: '',
      from: 'website@main',
    },
    // Words nobody listed are never kept from a draft.
    {
      kind: 'legal',
      slug: 'privacy',
      version: 'y-1',
      text: 'Draft only.',
      hash: '',
      from: 'website@dev',
    },
  ];
  const bucket = memoryBucket();
  const report = await archiveTexts({
    bucket,
    wanted,
    candidates,
    write: true,
  });
  assert.deepEqual(blocking(report), []);
  assert.deepEqual(
    names(report.saved),
    names([
      { slug: 'seller-terms', version: 'x-1' },
      { slug: 'seller-terms', version: 'x-2' },
      ...BOX_TEXTS.map((box) => ({ slug: box.kind, version: box.version })),
    ])
  );
  assert.equal(bucket.size(), 2 + BOX_TEXTS.length);
  // The next deploy finds them all kept, with nothing to read.
  const again = await archiveTexts({
    bucket,
    wanted,
    candidates: [],
    write: true,
  });
  assert.deepEqual(again.saved, []);
  assert.deepEqual(blocking(again), []);
  assert.equal(again.kept.length, wanted.length);
});

test('a deploy finds a version a newer draft replaced on both branches', async () => {
  const old = 'Version one, made up.';
  const kept = DRAFT_REFS.find((ref) => /^[0-9a-f]{40}$/.test(ref));
  assert.ok(kept, 'a commit is listed beside the branches');
  assert.deepEqual(DRAFT_REFS.slice(0, 2), ['main', 'dev']);
  // Both branches have the next version; only the commit has the first.
  const website = (async (address: string | URL | Request) => {
    const path = String(address);
    if (!path.endsWith('/content/legal-drafts/seller-terms.md'))
      return new Response('not here', { status: 404 });
    return new Response(
      path.includes(`/${kept}/`)
        ? `---\nversion: x-1\n---\n\n${old}\n`
        : '---\nversion: x-2\n---\n\nVersion two, made up.\n'
    );
  }) as typeof fetch;
  const wanted = await listedTexts({
    seller: [{ version: 'x-1', textHash: await legalTextHash(old) }],
    buying: [],
    fans: [],
  });
  const stops = async (refs: readonly string[]) =>
    names(
      blocking(
        await archiveTexts({
          bucket: memoryBucket(),
          wanted,
          candidates: await websiteDrafts(website, refs),
          write: true,
        })
      )
    );
  assert.deepEqual(await stops(['main', 'dev']), ['seller-terms x-1']);
  assert.deepEqual(await stops(DRAFT_REFS), []);
});

test('a deploy stops for a listed version whose text is found nowhere, but not for a lost one', async () => {
  const lost = LOST_TEXTS[0];
  const wanted = await listedTexts({
    seller: [
      { version: lost.version, textHash: '1'.repeat(64) },
      { version: 'x-3', textHash: '2'.repeat(64) },
    ],
    buying: [],
    fans: [],
  });
  // A text whose words aren't the hash listed is never kept under it.
  const report = await archiveTexts({
    bucket: memoryBucket(),
    wanted,
    candidates: [
      {
        kind: 'legal',
        slug: 'seller-terms',
        version: 'x-3',
        text: 'Other words.',
        hash: '2'.repeat(64),
        from: 'buildbase',
      },
    ],
    write: true,
  });
  assert.deepEqual(names(blocking(report)), ['seller-terms x-3']);
  assert.ok(
    report.missing.some((one) => one.lost && one.version === lost.version)
  );
});

test('only an enabled lock rule with no end that covers texts/ counts', () => {
  const rule = (over: object) => ({
    result: {
      rules: [
        {
          enabled: true,
          prefix: '',
          condition: { type: 'Indefinite' },
          ...over,
        },
      ],
    },
  });
  assert.equal(lockKeepsForever(rule({})), true);
  assert.equal(lockKeepsForever(rule({ prefix: 'texts/' })), true);
  assert.equal(lockKeepsForever(rule({ prefix: 'other/' })), false);
  assert.equal(lockKeepsForever(rule({ enabled: false })), false);
  assert.equal(
    lockKeepsForever(
      rule({ condition: { type: 'Age', maxAgeSeconds: 86400 } })
    ),
    false
  );
  assert.equal(lockKeepsForever({ result: { rules: [] } }), false);
  assert.equal(lockKeepsForever(null), false);
});

test('the records’ hashes are wanted with their tables, and their fee rules found', () => {
  const { wanted, found } = fromRecords([
    {
      table: 'consents',
      kind: 'legal',
      rows: [
        { slug: 'seller-terms', version: '1.2', hash: 'a'.repeat(64), n: 3 },
      ],
    },
    {
      table: 'consents',
      kind: 'fee-rule',
      rows: [{ hash: 'f'.repeat(64), text: FEE_TEXT, n: 2 }],
    },
    {
      table: 'sale_confirmations',
      kind: 'fee-rule',
      rows: [
        { hash: 'f'.repeat(64), n: 5 },
        { hash: 'nope', n: 1 },
      ],
    },
  ]);
  assert.equal(wanted.length, 3);
  assert.deepEqual(wanted[0].where, { consents: 3 });
  assert.equal(wanted[2].slug, 'fee-rule');
  assert.equal(found.length, 1);
  assert.equal(found[0].text, FEE_TEXT);
});
