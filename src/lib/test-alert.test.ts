// The team's test alert on /staff: one press makes one error that the alerts
// see (docs/DEPLOY.md, "Error alerts"). Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sendTestAlert, TEST_ALERT } from './test-alert.ts';

test('a press writes one error, under a name of its own', (t) => {
  const log = t.mock.method(console, 'error', () => {});
  assert.equal(sendTestAlert(), true);
  assert.equal(log.mock.callCount(), 1);
  assert.deepEqual(log.mock.calls[0].arguments, [TEST_ALERT]);
  assert.match(TEST_ALERT, /^TestAlert: /);
});

test('the same press later is the same error, so it can alert again', (t) => {
  const log = t.mock.method(console, 'error', () => {});
  sendTestAlert();
  sendTestAlert();
  const [first, second] = log.mock.calls;
  assert.deepEqual(first.arguments, second.arguments);
});

test('an error that could not be written says so', (t) => {
  t.mock.method(console, 'error', () => {
    throw new Error('no log');
  });
  assert.equal(sendTestAlert(), false);
});

test('every action of the staff screen asks who it is before anything else', () => {
  const source = readFileSync(
    new URL('../app/(app)/(main)/staff/actions.ts', import.meta.url),
    'utf8'
  );
  const actions = source.split(/^export async function /m).slice(1);
  assert.ok(actions.some((action) => action.startsWith('testAlert(')));
  for (const action of actions) {
    const [name, first] = action.split('\n');
    assert.match(first, /await requireStaff\(\);$/, name);
  }
});
