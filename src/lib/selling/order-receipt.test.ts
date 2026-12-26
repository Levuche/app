// Send the receipt again (#1553): who sees the button, and each refusal in
// words, the fourth in a day included. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import {
  keepsButton,
  mayResendReceipt,
  receiptRefusal,
  receiptRefusalWords,
  waitWords,
} from './order-receipt.ts';

const WORDS = CREATOR_SELLING_WORDS.ordersTable.sheet;

/** An error as the SDK throws it: the status, Buildbase's code and fields. */
const thrown = (status: number, body: Record<string, unknown> = {}) =>
  Object.assign(new Error('refused'), { status, ...body });

const order = (
  standing: Parameters<typeof mayResendReceipt>[0]['standing']
) => ({
  standing,
  buyer: { email: 'buyer@example.com' },
});

test('only the owner and admins get the button, on an order still paid with an email', () => {
  assert.equal(mayResendReceipt(order('paid'), true), true);
  assert.equal(mayResendReceipt(order('part-paid'), true), true);
  assert.equal(mayResendReceipt(order('partly-refunded'), true), true);
  // A role without `sell` (refused role).
  assert.equal(mayResendReceipt(order('paid'), false), false);
  for (const standing of ['refunded', 'disputed', 'not-completed'] as const)
    assert.equal(mayResendReceipt(order(standing), true), false, standing);
  assert.equal(
    mayResendReceipt({ standing: 'paid', buyer: { email: null } }, true),
    false
  );
});

test('a send less than a minute after the last says how long to wait', () => {
  const refusal = receiptRefusal(
    thrown(429, { code: 'RECEIPT_LIMITED', retryAfterSeconds: 42 })
  );
  assert.deepEqual(refusal, { kind: 'soon', wait: 42 });
  assert.equal(
    receiptRefusalWords(refusal),
    'It was sent less than a minute ago. Try again in 42 seconds.'
  );
  assert.equal(keepsButton(refusal), true);
});

test('the fourth in a day is refused in words, with the wait', () => {
  const refusal = receiptRefusal(
    thrown(429, { code: 'RECEIPT_LIMITED', retryAfterSeconds: 5 * 3600 - 10 })
  );
  assert.deepEqual(refusal, { kind: 'day', wait: 5 * 3600 - 10 });
  assert.equal(
    receiptRefusalWords(refusal),
    'It’s been sent three times today, the most for one day. You can send it again in about 5 hours.'
  );
});

test('a limit with no wait still says what happened', () => {
  const refusal = receiptRefusal(thrown(429, { code: 'RECEIPT_LIMITED' }));
  assert.deepEqual(refusal, { kind: 'limited' });
  assert.equal(receiptRefusalWords(refusal), WORDS.resendLimited);
});

test('each other refusal has its words', () => {
  const cases: [unknown, string, string][] = [
    // Another seller's order, never paid, or the buyer was erased.
    [thrown(404, { code: 'ORDER_NOT_FOUND' }), 'gone', WORDS.resendGone],
    // No order page to link to: Levuche's to fix.
    [
      thrown(409, { code: 'ORDER_STATE_CONFLICT' }),
      'broken',
      WORDS.resendBroken,
    ],
    // A role Buildbase refuses (workspace:selling:manage).
    [
      thrown(403, { message: 'Not allowed' }),
      'not-yours',
      WORDS.resendNotYours,
    ],
    // Today's live server, without the selling release: no such route.
    [thrown(404), 'unavailable', WORDS.resendUnavailable],
    // Buildbase down, selling off, the network.
    [thrown(502), 'failed', WORDS.resendFailed],
    [
      thrown(503, { code: 'SELLING_UNAVAILABLE' }),
      'failed',
      WORDS.resendFailed,
    ],
    [new TypeError('Failed to fetch'), 'failed', WORDS.resendFailed],
    // A 429 of another kind is no receipt limit.
    [thrown(429, { code: 'RATE_LIMITED' }), 'failed', WORDS.resendFailed],
    [null, 'failed', WORDS.resendFailed],
  ];
  for (const [err, kind, words] of cases) {
    const refusal = receiptRefusal(err);
    assert.equal(refusal.kind, kind, JSON.stringify(err));
    assert.equal(receiptRefusalWords(refusal), words);
  }
});

test('the button goes only when pressing again can’t help', () => {
  assert.equal(keepsButton({ kind: 'unavailable' }), false);
  assert.equal(keepsButton({ kind: 'gone' }), false);
  assert.equal(keepsButton({ kind: 'failed' }), true);
  assert.equal(keepsButton({ kind: 'day', wait: 7200 }), true);
});

test('a wait reads in seconds, then minutes, then hours', () => {
  assert.equal(waitWords(1), '1 second');
  assert.equal(waitWords(59), '59 seconds');
  assert.equal(waitWords(60), 'about a minute');
  assert.equal(waitWords(61), 'about 2 minutes');
  assert.equal(waitWords(3599), 'about 60 minutes');
  assert.equal(waitWords(3600), 'about an hour');
  assert.equal(waitWords(86_399), 'about 24 hours');
  // Never "0 seconds".
  assert.equal(waitWords(0), '1 second');
});
