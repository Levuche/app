import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerFromSignal } from './privacy-signal.ts';

test('a browser that sends the signal is a no to everything', () => {
  assert.deepEqual(answerFromSignal({ globalPrivacyControl: true }, null), {
    analytics: false,
    marketing: false,
  });
});

test('no signal, or one that is off, answers nothing', () => {
  assert.equal(answerFromSignal({}, null), null);
  assert.equal(answerFromSignal({ globalPrivacyControl: false }, null), null);
});

test('an answer the visitor gave stands', () => {
  for (const answered of [
    { analytics: true, marketing: true },
    { analytics: true, marketing: false },
    { analytics: false, marketing: false },
  ])
    assert.equal(
      answerFromSignal({ globalPrivacyControl: true }, answered),
      null
    );
});
