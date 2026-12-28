// A buyer's discount code on /buy (#263): asking Buildbase what it takes
// off, and saying so on the page. Buildbase checks the code again when the
// checkout starts, so what's kept here for a few seconds never decides a
// price: it only saves asking again for the same thing.
import { formatPrice } from '../../src/lib/billing.ts';
import {
  type CodeCheck,
  type CodeLine,
  fullCode,
  readCodeCheck,
} from '../../src/lib/selling/codes.ts';
import { BUYER_SELLING_WORDS } from '../../src/lib/selling-copy.ts';
import type { BuyView } from './buy.ts';
import { withoutQueries } from './log.ts';

const WORDS = BUYER_SELLING_WORDS.checkout.code;
const KEPT_MS = 15_000;
const MOST_KEPT = 500;

const checks = new Map<string, { until: number; read: CodeCheck }>();

/** Forgets what this isolate keeps: for tests, and a code just refused. */
export const forgetCodes = () => checks.clear();

/**
 * What a code takes off a line, or why it can't be used; null when that
 * can't be said now: Buildbase didn't answer, or too much was asked from
 * one place (`mayAsk`, counted only when Buildbase is asked).
 */
export async function checkCode({
  siteId,
  code,
  line,
  keep,
  mayAsk,
  send,
}: {
  siteId: string;
  /** As people know it, cleaned (cleanCode). */
  code: string;
  line: CodeLine;
  /** How long an answer may be kept, in milliseconds; 0 for not at all. */
  keep: number;
  mayAsk: () => Promise<boolean>;
  send: (path: string, body: unknown) => Promise<Response>;
}): Promise<CodeCheck | null> {
  const { itemId, variantId, priceId, amount, quantity } = line;
  const name = JSON.stringify([
    siteId,
    code,
    itemId,
    variantId,
    priceId,
    amount,
    quantity,
  ]);
  const now = Date.now();
  const kept = checks.get(name);
  if (keep && kept && kept.until > now) return kept.read;
  if (!(await mayAsk())) return null;
  try {
    const answer = await send('/cart/coupon', {
      code: fullCode(siteId, code),
      lines: [{ itemId, variantId, priceId, amount, quantity }],
    });
    if (!answer.ok) {
      await answer.body?.cancel();
      // The status only: a code is the seller's own business.
      console.error(`A discount code was not checked (${answer.status})`);
      return null;
    }
    const read = readCodeCheck(await answer.json().catch(() => null), line);
    if (!read) return null;
    if (checks.size >= MOST_KEPT) checks.clear();
    if (keep) checks.set(name, { until: now + Math.min(keep, KEPT_MS), read });
    return read;
  } catch (error) {
    console.error(
      'A discount code was not checked',
      withoutQueries(String(error))
    );
    return null;
  }
}

/**
 * The buy page with what its code does: the new price at the top and in
 * words by the box, or why it can't be used. `found` is null when that
 * can't be said now, and 'later' while nothing is picked to work it out on.
 */
export function drawCode(
  view: BuyView,
  value: string,
  found: CodeCheck | 'later' | null,
  { ships = false, changed = false } = {}
): BuyView {
  if (found === null || found === 'later')
    return {
      ...view,
      code: { value, line: found ? WORDS.later : WORDS.cantCheck },
    };
  if ('refusal' in found)
    return { ...view, code: { value, problem: WORDS.refused[found.refusal] } };
  const money = (amount: number) =>
    formatPrice({ amount, currency: found.currency });
  const pay = money(found.pay);
  const says = (ships ? WORDS.offShipped : WORDS.off)(
    value,
    money(found.off),
    pay,
    money(found.before)
  );
  const priceLine = WORDS.price(pay, value);
  return {
    ...view,
    priceLine,
    ...(view.ship ? { ship: { ...view.ship, priceLine } } : {}),
    code: {
      value,
      line: changed ? `${WORDS.changed} ${says}` : says,
      seen: found.pay,
    },
  };
}
