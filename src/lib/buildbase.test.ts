// Which Buildbase client a call uses (buildbase.ts): a read gives up after a
// few seconds, a write doesn't, since one given up on may still have
// happened. Read from the code, as the clients need a real request. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('..', import.meta.url));

const WRITE =
  /\bbb\.(workspace\.(create|update|delete)|addOns\.purchase|users\.(remove|update\w*)|invitations\.(create|resend|revoke))\(/;

test('nothing that makes, buys or removes is given up on early', () => {
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
    (path) => /\.tsx?$/.test(path) && !/\.test\.ts$/.test(path)
  );
  const writers = files.filter((path) =>
    readFileSync(join(src, path), 'utf8').includes('bbWrites.')
  );
  assert.ok(writers.length >= 5, writers.join(', '));
  for (const path of files) {
    // An agent's own client (ctx.bb) keeps the SDK's own timeout.
    const code = readFileSync(join(src, path), 'utf8').replaceAll('ctx.bb', '');
    assert.doesNotMatch(code, WRITE, path);
  }
});
