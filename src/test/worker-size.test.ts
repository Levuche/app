// CI's limit on the app Worker's size (docs/DEPLOY.md, "What the Worker
// loads"), scripts/worker-size.mjs, and the build that keeps it small.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

function check(said: string) {
  const dir = mkdtempSync(join(tmpdir(), 'levuche-size-'));
  const file = join(dir, 'out.txt');
  writeFileSync(file, said);
  const ran = spawnSync(
    process.execPath,
    [resolve('scripts/worker-size.mjs'), file],
    { encoding: 'utf8' }
  );
  rmSync(dir, { recursive: true, force: true });
  return ran;
}

test('a Worker of the usual size passes, and one that doubled fails', () => {
  const usual = check('Total Upload: 28672.38 KiB / gzip: 6482.22 KiB\n');
  assert.equal(usual.status, 0, usual.stderr);
  assert.match(usual.stdout, /28\.0 of 36 MiB/);
  const doubled = check('Total Upload: 48037.78 KiB / gzip: 11081.90 KiB\n');
  assert.equal(doubled.status, 1);
  assert.match(doubled.stderr, /46\.9 MiB/);
});

test('an output with no size in it fails rather than passes unread', () => {
  assert.equal(check('Something else\n').status, 1);
});

test('both builds use webpack', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.match(scripts.build, /next build --webpack$/);
  assert.match(scripts['e2e:build'], /next build --webpack$/);
});
