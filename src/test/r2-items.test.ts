// The scripts' way into a private R2 bucket (scripts/r2-items.mjs), against
// the stand-in the other script tests use, and which settings each
// workflow's jobs take (docs/DEPLOY.md, Workflow settings). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { r2Items } from '../../scripts/r2-items.mjs';
import { standInR2 } from './r2.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-r2-items-'));
let r2: Awaited<ReturnType<typeof standInR2>>;

before(async () => {
  mkdirSync(join(dir, 'buckets', 'fonts'), { recursive: true });
  r2 = await standInR2(dir);
  Object.assign(process.env, r2.env('buckets'));
});
after(() => {
  r2.stop();
  rmSync(dir, { recursive: true, force: true });
});

const headersOf = (key: string) =>
  JSON.parse(
    readFileSync(join(dir, 'buckets', '.headers', 'fonts', key), 'utf8')
  );

test('an object comes back as it went, with what was said about it', async () => {
  const bucket = r2Items('fonts');
  assert.equal(await bucket.head('texts/a b'), null);
  assert.equal(await bucket.get('texts/a b'), null);
  await bucket.put('texts/a b', 'Résumé\n', {
    httpMetadata: { contentType: 'text/markdown; charset=utf-8' },
    customMetadata: { kind: 'legal', savedAt: '2026-12-26T00:00:00Z' },
  });
  const there = await bucket.get('texts/a b');
  assert.equal(await there?.text(), 'Résumé\n');
  assert.equal(there?.customMetadata.kind, 'legal');
  assert.ok(await bucket.head('texts/a b'));
});

test('a write that must not replace anything answers null, and changes nothing', async () => {
  const bucket = r2Items('fonts');
  const once = { onlyIf: new Headers({ 'if-none-match': '*' }) };
  assert.ok(await bucket.put('once', 'first', once));
  assert.equal(await bucket.put('once', 'second', once), null);
  assert.equal(await (await bucket.get('once'))?.text(), 'first');
  // fetch adds nothing that R2 would keep with the object.
  assert.equal(headersOf('once')['cache-control'], undefined);
});

test('a missing bucket and a refusal are faults, never "not there"', async () => {
  await assert.rejects(r2Items('elsewhere').get('x'), /404 NoSuchBucket/);
  process.env.R2_ITEMS_KEY_ID = 'another';
  try {
    await assert.rejects(r2Items('fonts').head('x'), /R2 said 403/);
    await assert.rejects(r2Items('fonts').put('x', 'y'), /403 AccessDenied/);
    process.env.R2_ITEMS_KEY_ID = '';
    assert.throws(() => r2Items('fonts'), /R2_ITEMS_KEY_ID/);
  } finally {
    Object.assign(process.env, r2.env('buckets'));
  }
});

test('the Fonts workflow keeps names, types and how long each is kept', () => {
  const folder = join(dir, 'dist');
  mkdirSync(join(folder, 'inter'), { recursive: true });
  writeFileSync(join(folder, 'inter', 'a1b2.woff2'), 'font');
  writeFileSync(join(folder, 'inter', 'OFL.txt'), 'licence');
  const ran = spawnSync(
    process.execPath,
    ['scripts/r2-items.mjs', 'put', 'fonts', folder],
    { encoding: 'utf8' }
  );
  assert.equal(ran.status, 0, ran.stdout + ran.stderr);
  assert.deepEqual(headersOf('inter/a1b2.woff2'), {
    'content-type': 'font/woff2',
    'cache-control': 'public, max-age=31536000, immutable',
  });
  assert.deepEqual(headersOf('inter/OFL.txt'), {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'public, max-age=86400',
  });
});

/** Each job of a workflow, by its name in the file. */
function jobsOf(name: string) {
  const text = readFileSync(join('.github/workflows', name), 'utf8');
  const jobs = text.split(/^jobs:$/m)[1].split(/^ {2}(?=[\w-]+:$)/m);
  return jobs.slice(1).map((body) => ({
    job: `${name} ${body.split(':')[0]}`,
    body,
    environment:
      /^ {4}environment:(?: (.+)|\n {6}name: (.+))$/m
        .exec(body)
        ?.slice(1)
        .find(Boolean) ?? null,
  }));
}

test('a job that uses Cloudflare names its environment', () => {
  const using = readdirSync('.github/workflows')
    .flatMap(jobsOf)
    .filter(({ body }) => /secrets\.(CLOUDFLARE|R2_ITEMS)_/.test(body));
  assert.ok(using.length >= 8);
  for (const { job, environment } of using) assert.ok(environment, job);
  const inBackup = using.filter((one) => one.environment === 'backup');
  assert.equal(inBackup.length, 2);
  for (const { job, body } of using)
    assert.equal(
      /secrets\.CLOUDFLARE_BACKUP_TOKEN/.test(body),
      inBackup.some((one) => one.job === job),
      job
    );
});

test('no workflow or script goes to a bucket another way', () => {
  for (const folder of ['.github/workflows', 'scripts'])
    for (const file of readdirSync(folder).filter((name) =>
      /\.(yml|mjs|ts)$/.test(name)
    ))
      assert.doesNotMatch(
        readFileSync(join(folder, file), 'utf8'),
        /wrangler r2|'r2',/,
        file
      );
});
