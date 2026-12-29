// How another app checks an event, and the words for its answers. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  answerWords,
  isCheckBy,
  knownApp,
  secretHeader,
} from './event-checks.ts';

test('an app is known by its own address, never by one that looks like it', () => {
  for (const [url, app] of [
    ['https://hooks.zapier.com/hooks/catch/1/a', 'zapier'],
    ['https://hook.eu1.make.com/abc', 'make'],
    ['https://maya.app.n8n.cloud/webhook/a', 'n8n'],
    ['https://n8n.maya.example/webhook/a', 'n8n'],
    ['https://notmake.com/a', null],
    ['https://make.com.example.net/a', null],
    ['https://zapier.example.net/make.com', null],
  ] as const)
    assert.equal(knownApp(url), app, url);
  assert.equal(secretHeader('https://hook.us2.make.com/a'), 'x-make-apikey');
  assert.equal(secretHeader('https://notmake.com/a'), 'x-levuche-secret');
});

test('only the two ways to check are taken', () => {
  assert.ok(isCheckBy('secret') && isCheckBy('signature'));
  for (const no of ['', 'none', null, undefined, 1])
    assert.equal(isCheckBy(no), false);
});

test('every answer names the app, its number and what to do', () => {
  const from = { host: 'hooks.example.com', secretEnd: 'aB3x' } as const;
  const said = new Set<string>();
  for (const answer of [302, 400, 401, 404, 410, 429, 500]) {
    const { short, fix } = answerWords(answer, { ...from, checkBy: 'secret' });
    for (const words of [short, fix]) {
      assert.match(words, /hooks\.example\.com/);
      assert.match(words, new RegExp(`\\(${answer}\\)`));
    }
    assert.match(fix, /\.$/);
    said.add(fix);
  }
  assert.equal(said.size, 7);
  assert.match(
    answerWords(0, { ...from, checkBy: 'secret' }).fix,
    /within 5 seconds/
  );
  // A refusal is the moment to compare the secret.
  for (const checkBy of ['secret', 'signature'] as const)
    assert.match(answerWords(403, { ...from, checkBy }).fix, /ends in aB3x/);
});
