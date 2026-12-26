// A list's missing row fails a pull request and only warns on dev's push
// (undecided.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { undecided } from './undecided.ts';

const run = (env: Record<string, string>) => {
  const warned: string[] = [];
  undecided(['a/route.ts: say it'], env, (line) => warned.push(line));
  return warned;
};

test('a missing row fails everywhere but on the push that deploys dev', () => {
  for (const env of [
    {},
    { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/1/merge' },
    { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main' },
  ] as Record<string, string>[])
    assert.throws(() => run(env), /a\/route\.ts: say it/);
  assert.deepEqual(
    run({ GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/dev' }),
    ['Not decided yet: a/route.ts: say it']
  );
});

test('nothing missing says nothing', () => {
  undecided([], {}, () => assert.fail('warned'));
});
