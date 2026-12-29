/*
 * Refund in an order's sheet when two people refund one order (#1553).
 * Every refund says what the sheet showed as refunded (`seenRefunded`);
 * when somebody refunded meanwhile, Buildbase refuses it with 409
 * `ORDER_STATE_CONFLICT` before Stripe is asked, so the same money never
 * goes back twice. This then refunds nothing more, reads the order again
 * and says what is refunded and left now. Plain functions, for node's test
 * runner; the sheet passes in the SDK's refund and read.
 *
 * An order paid in parts (#395) still goes back one payment at a time
 * (`refundSteps`): each step says what the step before it left refunded.
 * Of a membership (#346) only its latest month or year goes back, with the
 * price of each move to another tier made in it.
 * A platform from before the selling release refuses a body with
 * `seenRefunded`, and the SDK then asks once more without it, so a refund
 * there works as it did.
 */
import {
  latestPeriod,
  paymentRefunds,
  readSaleDetail,
  refundSteps,
  type SaleDetail,
} from './sales.ts';

/** What an order stands at after somebody else refunded it, minor units. */
export interface RefundRace {
  refunded: number;
  left: number;
}

/** What one press of Refund came to. */
export interface RefundRun<T> {
  /**
   * The order as it now stands: the last refund's answer, or the order
   * read again after a refusal. Null when neither came back.
   */
  last: T | null;
  /** Somebody else refunded meanwhile; nothing more was sent. */
  raced: RefundRace | null;
  /** All that was left went back. */
  done: boolean;
}

/** One refund as the sheet asks for it. */
export interface RefundAsk {
  paymentId?: string;
  reason?: string;
  seenRefunded: number;
}

/** The race an order read again shows, against what the sheet saw. */
function raceOf(now: SaleDetail | null, seen: number): RefundRace | null {
  if (!now || now.refunded === seen) return null;
  return { refunded: now.refunded, left: now.refundable };
}

/**
 * Refunds all that is left of `shown`, as the sheet showed it. `refund`
 * is `useRefundSale().refund` for this order (null when refused); `read`
 * reads the order again (null when it can't).
 */
export async function refundWhatIsLeft<T>({
  shown,
  reason,
  refund,
  read,
}: {
  shown: SaleDetail;
  reason?: string;
  refund: (ask: RefundAsk) => Promise<T | null>;
  read: () => Promise<T | null>;
}): Promise<RefundRun<T>> {
  const why = reason ? { reason } : {};
  let seen = shown.refunded;
  let steps = refundSteps(shown);
  if (shown.inParts || shown.renews) {
    // The list leaves payments out, so the order is read on its own first.
    const raw = await read();
    const now = raw === null ? null : readSaleDetail(raw);
    if (!now) return { last: null, raced: null, done: false };
    const raced = raceOf(now, seen);
    if (raced) return { last: raw, raced, done: false };
    // A membership renewed or moved tier meanwhile: not what the sheet showed.
    if (
      shown.renews &&
      (now.refundable !== shown.refundable ||
        latestPeriod(now.payments)?.id !== latestPeriod(shown.payments)?.id)
    )
      return { last: raw, raced: null, done: false };
    steps = refundSteps(now);
  }
  let last: T | null = null;
  for (const step of steps) {
    const answer = await refund({ ...step, ...why, seenRefunded: seen });
    if (answer === null) {
      // Refused: read it again, to tell a race from any other refusal and
      // to show what did go back.
      const raw = await read();
      const now = raw === null ? null : readSaleDetail(raw);
      const raced = raceOf(now, seen);
      return { last: now ? raw : last, raced, done: false };
    }
    last = answer;
    const after = readSaleDetail(answer);
    if (after) seen = after.refunded;
  }
  const left = last === null ? null : readSaleDetail(last)?.refundable;
  return { last, raced: null, done: last !== null && !left };
}

/**
 * Refunds what is left of one payment of a membership (#386), as the sheet
 * showed it. The order is read again first: when anything was refunded
 * meanwhile, or that payment would now do something else to the membership,
 * nothing is sent.
 */
export async function refundOnePayment<T>({
  shown,
  paymentId,
  reason,
  refund,
  read,
}: {
  shown: SaleDetail;
  paymentId: string;
  reason?: string;
  refund: (ask: RefundAsk) => Promise<T | null>;
  read: () => Promise<T | null>;
}): Promise<RefundRun<T>> {
  const of = (sale: SaleDetail) =>
    paymentRefunds(sale).find(({ id }) => id === paymentId);
  const raw = await read();
  const now = raw === null ? null : readSaleDetail(raw);
  if (!now) return { last: null, raced: null, done: false };
  const raced = raceOf(now, shown.refunded);
  if (raced) return { last: raw, raced, done: false };
  const [saw, is] = [of(shown), of(now)];
  if (!saw || saw.left !== is?.left || saw.ends !== is.ends)
    return { last: raw, raced: null, done: false };
  const answer = await refund({
    paymentId,
    ...(reason ? { reason } : {}),
    seenRefunded: now.refunded,
  });
  if (answer !== null) return { last: answer, raced: null, done: true };
  const again = await read();
  const after = again === null ? null : readSaleDetail(again);
  return {
    last: after ? again : raw,
    raced: raceOf(after, now.refunded),
    done: false,
  };
}
