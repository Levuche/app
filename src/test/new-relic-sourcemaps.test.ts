// The deploy job's source map step (#165), scripts/new-relic-sourcemaps.mjs:
// a map New Relic already holds (409) counts as sent, any other refusal
// doesn't, and no map is left in the build either way. The script runs in
// a made-up build folder with fetch replaced, so nothing leaves this
// machine. The site, app id and key here are made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

const SCRIPT = resolve('scripts/new-relic-sourcemaps.mjs');
const SITE = 'https://app.example';

/**
 * Stands in for New Relic: answers each upload with the status named in
 * NR_ANSWERS for that chunk (201 when it names none), and never fetches.
 */
const FAKE_NEW_RELIC = `data:text/javascript,${encodeURIComponent(`
  const answers = JSON.parse(process.env.NR_ANSWERS);
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith('https://sourcemaps.service.newrelic.com/'))
      throw new Error('unexpected address ' + url);
    const chunk = init.body.get('javascriptUrl').split('/').pop();
    return new Response('', { status: answers[chunk] ?? 201 });
  };
`)}`;

/** Runs the script on a build of `chunks`, each with its own map. */
function run(chunks: string[], answers: Record<string, number>) {
  const dir = mkdtempSync(join(tmpdir(), 'levuche-maps-'));
  const roots = ['.next/static', '.open-next/assets/_next/static'];
  for (const root of roots) {
    mkdirSync(join(dir, root, 'chunks'), { recursive: true });
    for (const chunk of chunks) {
      mkdirSync(join(dir, root, 'chunks', dirname(chunk)), { recursive: true });
      writeFileSync(
        join(dir, root, 'chunks', chunk),
        `console.log(1);\n//# sourceMappingURL=${basename(chunk)}.map`
      );
      writeFileSync(join(dir, root, 'chunks', `${chunk}.map`), '{}');
    }
  }
  const ran = spawnSync(
    process.execPath,
    ['--import', FAKE_NEW_RELIC, SCRIPT, SITE],
    {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        NEW_RELIC_USER_API_KEY: 'made-up-key',
        NEXT_PUBLIC_NEW_RELIC_APP_ID: '123',
        NEXT_PUBLIC_NEW_RELIC_REGION: '',
        NR_ANSWERS: JSON.stringify(answers),
      },
    }
  );
  const left: string[] = [];
  for (const root of roots)
    for (const name of readdirSync(join(dir, root, 'chunks'), {
      recursive: true,
    }) as string[])
      if (name.endsWith('.map')) left.push(name);
  rmSync(dir, { recursive: true, force: true });
  return { ...ran, left };
}

test('a map New Relic already holds counts as sent', () => {
  const ran = run(['new.js', 'same.js', 'old.js'], {
    'same.js': 409,
    'old.js': 409,
  });
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /^Source maps sent to New Relic: 3 of 3\.$/m);
  assert.match(
    ran.stdout,
    /^New Relic already had 2 of them from an earlier deploy\.$/m
  );
  assert.doesNotMatch(ran.stderr, /refused/);
  assert.match(ran.stdout, /^Source maps removed from the build: 6\.$/m);
  assert.deepEqual(ran.left, []);
});

test('any other refusal is still counted and named', () => {
  const ran = run(['new.js', 'same.js', 'bad.js'], {
    'same.js': 409,
    'bad.js': 500,
  });
  assert.equal(ran.status, 0, 'a failed upload never stops a deploy');
  assert.match(ran.stdout, /^Source maps sent to New Relic: 2 of 3\.$/m);
  assert.match(
    ran.stdout,
    /^New Relic already had 1 of them from an earlier deploy\.$/m
  );
  assert.match(
    ran.stderr,
    /^New Relic refused https:\/\/app\.example\/_next\/static\/chunks\/bad\.js: 500$/m
  );
  assert.doesNotMatch(ran.stderr, /same\.js/);
  assert.deepEqual(ran.left, []);
});

test('with nothing already held, the second line is left out', () => {
  const ran = run(['new.js'], {});
  assert.match(ran.stdout, /^Source maps sent to New Relic: 1 of 1\.$/m);
  assert.doesNotMatch(ran.stdout, /already had/);
  assert.deepEqual(ran.left, []);
});

test('a route’s own chunk is sent at the address the browser asks for', () => {
  const ran = run(['app/sites/[workspaceId]/(tabs)/page.js'], {
    'page.js': 500,
  });
  // The refusal names the address: brackets encoded, as Next.js asks.
  assert.match(
    ran.stderr,
    /_next\/static\/chunks\/app\/sites\/%5BworkspaceId%5D\/\(tabs\)\/page\.js: 500$/m
  );
  assert.deepEqual(ran.left, []);
});
