import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  agentRequestNeedsEmail,
  buyNeedsEmail,
  codeDigits,
  upgradeRefusalLine,
} from './guest-upgrade.ts';

test('no refusal, no line', () => {
  assert.equal(upgradeRefusalLine(null), '');
});

test('each refusal has its own plain line', () => {
  const lines = [
    'email_unavailable',
    'disposable_email',
    'cooldown',
    'invalid_code',
    'code_expired',
    'signup_closed',
  ].map((code) => upgradeRefusalLine({ code }));
  assert.equal(new Set(lines).size, lines.length);
  assert.match(lines[0], /already have a Levuche account/);
});

test('a cooldown counts down', () => {
  assert.match(upgradeRefusalLine({ code: 'cooldown' }, 12), /12 seconds/);
});

test('an unreachable service says so', () => {
  assert.match(upgradeRefusalLine({ unreachable: true }), /couldn’t reach/);
});

test('anything else gets the general line', () => {
  assert.match(upgradeRefusalLine({ code: 'something_new' }), /didn’t work/);
});

test('the code box keeps six digits of what was typed or pasted', () => {
  assert.equal(codeDigits(' 123-456 7'), '123456');
});

test('a guest’s buy always stops for an email', () => {
  assert.equal(buyNeedsEmail({ guest: true }), true);
  assert.equal(buyNeedsEmail({ guest: false }), false);
});

test("a guest confirming an agent's buy gives an email first", () => {
  assert.equal(agentRequestNeedsEmail('billing', { guest: true }), true);
  assert.equal(agentRequestNeedsEmail('billing', { guest: false }), false);
  assert.equal(agentRequestNeedsEmail('team', { guest: true }), true);
  assert.equal(agentRequestNeedsEmail('team', { guest: false }), false);
  assert.equal(agentRequestNeedsEmail('live', { guest: true }), false);
  assert.equal(agentRequestNeedsEmail(undefined, { guest: true }), false);
});
