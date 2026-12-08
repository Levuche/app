import assert from 'node:assert/strict';
import test from 'node:test';
import { loggable, withoutQueries } from './log.ts';

// MADE UP order and token.
const TOKEN = 'made-up-token-0000';
const AT = `https://sam.levuche.page/order?order=000000000000000000000000&token=${TOKEN}`;

test('no query, and so no order token, reaches a log (#357)', () => {
  assert.equal(
    withoutQueries(`Invalid URL: ${AT}`),
    'Invalid URL: https://sam.levuche.page/order?…'
  );
  assert.equal(withoutQueries('no address here'), 'no address here');
  const error = new TypeError(`Could not read ${AT} (status 500)`);
  const line = loggable(error);
  assert.doesNotMatch(line, new RegExp(TOKEN));
  assert.match(
    line,
    /TypeError: Could not read https:\/\/sam\.levuche\.page\/order\?… \(status 500\)/
  );
  const bare = new Error(`at ${AT}`);
  bare.stack = undefined;
  assert.equal(loggable(bare), 'Error: at https://sam.levuche.page/order?…');
  // Anything thrown that isn't an Error says only what it was.
  assert.equal(loggable(AT), '(a thrown string)');
  assert.equal(loggable({ url: AT }), '(a thrown object)');
});
