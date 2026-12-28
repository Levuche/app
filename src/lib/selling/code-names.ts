/*
 * What a discount code is called (#263): as a creator makes it and a buyer
 * types it, and as Buildbase keeps it. Apart from codes.ts so an order can
 * name its code without everything a price needs. No imports.
 *
 * Buildbase keeps every page's codes in one list, where a code is used
 * once: two creators couldn't both have SUMMER. So each is kept with its
 * page's own start in front (`codeStart`), which is added on the buy page
 * and taken off wherever a code is shown. No creator or buyer ever types
 * or sees it.
 */

/** A code as a creator makes it. */
export const CODE_LEAST = 3;
export const CODE_MOST = 20;
const CODE = /^[A-Z0-9][A-Z0-9_-]{2,19}$/;

const BASE32 = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789';
const START_LENGTH = 10;

/**
 * What a page's codes start with in Buildbase, made from its site id (a
 * random UUID, whose first 12 hex digits these are): "Q7R2KD0XWA-".
 */
export function codeStart(siteId: string): string {
  const hex = siteId.toLowerCase().replace(/[^0-9a-f]/g, '');
  let left = parseInt(hex.slice(0, 12).padEnd(12, '0'), 16);
  let start = '';
  while (start.length < START_LENGTH) {
    start = BASE32[left % 32] + start;
    left = Math.floor(left / 32);
  }
  return `${start}-`;
}

/** A code as typed, in capitals with no spaces; '' when it can't be one. */
export function cleanCode(typed: unknown): string {
  if (typeof typed !== 'string') return '';
  const code = typed.slice(0, 200).replace(/\s+/g, '').toUpperCase();
  return CODE.test(code) ? code : '';
}

/** A typed code to draw again, whether it can be one or not. */
export const codeTyped = (typed: unknown): string =>
  typeof typed === 'string' ? typed.trim().slice(0, 40) : '';

/** A code as Buildbase keeps it. */
export const fullCode = (siteId: string, code: string) =>
  `${codeStart(siteId)}${code}`;

const START = new RegExp(`^[${BASE32}]{${START_LENGTH}}-`);

/**
 * Buildbase's code as people know it, without its page's start. Every code
 * is made on this app's own screen, so every one has a start.
 */
export const shownCode = (code: unknown): string =>
  typeof code === 'string' ? code.replace(START, '') : '';

/** An order's code and what it took off, or null for an order without. */
export function orderCode(order: {
  coupon?: unknown;
}): { code: string; off: number } | null {
  const coupon =
    typeof order.coupon === 'object' && order.coupon !== null
      ? (order.coupon as Record<string, unknown>)
      : null;
  const code = shownCode(coupon?.code).slice(0, 40);
  const off = coupon?.discount;
  return code && typeof off === 'number' && Number.isInteger(off) && off > 0
    ? { code, off }
    : null;
}
