/*
 * Send the receipt again (#1553): the button in an order's sheet in
 * Selling > Orders, and what each answer from Buildbase means for it.
 * Buildbase sends the receipt only to the address the order was bought
 * with, once a minute and three times a day for each order, whoever
 * presses; past that it answers 429 `RECEIPT_LIMITED` with the seconds to
 * wait (`retryAfterSeconds`: up to 60 after the last send, more once the
 * day's three are used). Plain data and functions, for node's test
 * runner; no ui, no fetch.
 *
 * A platform from before the selling release has no such route: it
 * answers a bare 404, which `receiptRefusal` reads as `unavailable`, so the
 * sheet says so once and takes the button away instead of failing again.
 */
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import type { OrderStanding } from './order.ts';

const WORDS = CREATOR_SELLING_WORDS.ordersTable.sheet;

/** Buildbase's code for a receipt sent again too often. */
export const RECEIPT_LIMITED = 'RECEIPT_LIMITED';
/** Past this wait, the day's three are used, not the minute's one. */
const MINUTE_SECONDS = 60;

/** Orders a buyer was sent a receipt for, which can be sent again. */
const RECEIPTED: ReadonlySet<OrderStanding> = new Set([
  'paid',
  'part-paid',
  'partly-refunded',
]);

/**
 * Whether the sheet offers Send the receipt again: to the owner and
 * admins (`sell`, the same as Refund: Buildbase checks
 * `workspace:selling:manage` on the send), for an order still paid that
 * has a buyer's email.
 */
export function mayResendReceipt(
  order: { standing: OrderStanding; buyer: { email: string | null } },
  canManage: boolean
): boolean {
  return (
    canManage && RECEIPTED.has(order.standing) && Boolean(order.buyer.email)
  );
}

/** Why a send was refused, and the seconds to wait when it says. */
export type ReceiptRefusal =
  | { kind: 'soon'; wait: number }
  | { kind: 'day'; wait: number }
  | { kind: 'limited' }
  | { kind: 'gone' }
  | { kind: 'unavailable' }
  | { kind: 'broken' }
  | { kind: 'not-yours' }
  | { kind: 'failed' };

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

/**
 * What an error thrown by `SalesApi.resendReceipt` means. The SDK's error
 * carries the HTTP `status`, Buildbase's `code` and `retryAfterSeconds`.
 */
export function receiptRefusal(err: unknown): ReceiptRefusal {
  const error = record(err);
  const status = typeof error.status === 'number' ? error.status : null;
  const code = typeof error.code === 'string' ? error.code : null;
  const wait =
    typeof error.retryAfterSeconds === 'number' &&
    Number.isFinite(error.retryAfterSeconds) &&
    error.retryAfterSeconds > 0
      ? Math.ceil(error.retryAfterSeconds)
      : null;
  if (code === RECEIPT_LIMITED) {
    if (wait === null) return { kind: 'limited' };
    return wait > MINUTE_SECONDS
      ? { kind: 'day', wait }
      : { kind: 'soon', wait };
  }
  // Never paid, another seller's, or its buyer was erased.
  if (code === 'ORDER_NOT_FOUND') return { kind: 'gone' };
  // Buildbase has no order page of the app's to link the receipt to:
  // Levuche's to fix, not the creator's.
  if (code === 'ORDER_STATE_CONFLICT') return { kind: 'broken' };
  if (status === 401 || status === 403) return { kind: 'not-yours' };
  // No such route: a platform from before the selling release.
  if (status === 404 || status === 405 || status === 501)
    return { kind: 'unavailable' };
  // Buildbase down, selling switched off, a 429 of another kind, the
  // network: nothing was sent, and a press later may work.
  return { kind: 'failed' };
}

/** A wait in words: seconds under a minute, then minutes, then hours. */
export function waitWords(seconds: number): string {
  if (seconds < MINUTE_SECONDS) return WORDS.seconds(Math.max(seconds, 1));
  if (seconds < 3600) return WORDS.minutes(Math.ceil(seconds / 60));
  return WORDS.hours(Math.ceil(seconds / 3600));
}

/** The sentence the sheet says for a refusal. */
export function receiptRefusalWords(refusal: ReceiptRefusal): string {
  switch (refusal.kind) {
    case 'soon':
      return WORDS.resendSoon(waitWords(refusal.wait));
    case 'day':
      return WORDS.resendDay(waitWords(refusal.wait));
    case 'limited':
      return WORDS.resendLimited;
    case 'gone':
      return WORDS.resendGone;
    case 'unavailable':
      return WORDS.resendUnavailable;
    case 'broken':
      return WORDS.resendBroken;
    case 'not-yours':
      return WORDS.resendNotYours;
    case 'failed':
      return WORDS.resendFailed;
  }
}

/**
 * Whether the button stays after a refusal. It goes when pressing again
 * can't help: no such route, or no receipt to send.
 */
export const keepsButton = (refusal: ReceiptRefusal) =>
  refusal.kind !== 'unavailable' && refusal.kind !== 'gone';
