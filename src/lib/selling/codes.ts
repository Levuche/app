/*
 * A creator's discount codes (#263): what a code may be, what the form for
 * one asks, and what a buyer is told about the one they typed. Plain data
 * and functions, for node's test runner, the app and the sites Worker; no
 * ui, no fetch.
 *
 * The codes are Buildbase's coupons, owned by the page's own seller, so
 * Buildbase checks the uses, the dates and the products again at checkout.
 * What they're called there and here is in code-names.ts.
 */
import { amountTyped, type PriceMode, typedAmount } from './price-terms.ts';
import { cleanCode, fullCode, shownCode } from './code-names.ts';
import { modeOf, type SaleCard } from './current.ts';
import { serviceOf } from './services.ts';
import { MEMBERSHIP_TYPE } from './memberships.ts';
import { TIP_TYPE } from './tips.ts';

export * from './code-names.ts';

/** The fields on the buy page's form, and its address's `code`. */
export const CODE_FIELD = 'code';
/** What the page last said they'd pay with the code, in minor units. */
export const CODE_SEEN = 'code_seen';
/** The Apply button: the form again, with what the code takes off. */
export const CODE_APPLY = 'code_check';
/** Of those, what never makes one press different from another. */
const CODE_FIELDS = new Set([CODE_FIELD, CODE_SEEN, CODE_APPLY]);

/**
 * The most a percent code takes off: 99%, never all. An order of $0 has no
 * payment page, so Buildbase would skip what is only asked there, such as
 * where to send something.
 */
export const PERCENT_MOST = 99;
/** Buildbase's own limits for a coupon. */
export const USES_MOST = 1_000_000;
export const ITEMS_MOST = 50;

/** A coupon of Buildbase's, as far as this screen reads it. */
export interface CodeCoupon {
  _id: string;
  code: string;
  kind: 'percent' | 'amount';
  percentBps: number | null;
  amount: number | null;
  currency: string | null;
  maxRedemptions: number | null;
  perBuyerOnce: boolean;
  startsAt: string | null;
  endsAt: string | null;
  itemIds: string[];
  active: boolean;
  redeemed: number;
}

/** Where a code stands today. */
export type CodeStanding = 'active' | 'off' | 'scheduled' | 'ended' | 'used-up';

export function standingOfCode(
  coupon: Pick<
    CodeCoupon,
    'active' | 'startsAt' | 'endsAt' | 'maxRedemptions' | 'redeemed'
  >,
  now = Date.now()
): CodeStanding {
  if (!coupon.active) return 'off';
  if (coupon.endsAt && Date.parse(coupon.endsAt) <= now) return 'ended';
  if (
    coupon.maxRedemptions !== null &&
    coupon.redeemed >= coupon.maxRedemptions
  )
    return 'used-up';
  if (coupon.startsAt && Date.parse(coupon.startsAt) > now) return 'scheduled';
  return 'active';
}

/** A code's start and end, each with whether it's behind us. */
export const codeDates = (
  coupon: Pick<CodeCoupon, 'startsAt' | 'endsAt'>,
  now = Date.now()
) =>
  (['startsAt', 'endsAt'] as const).flatMap((edge) => {
    const at = coupon[edge];
    return at ? [{ edge, at, past: Date.parse(at) <= now }] : [];
  });

/** `codes_until` of a page with a code that has no end. */
export const NO_END = '9999-12-31T00:00:00.000Z';

/**
 * Until when the page's buy pages ask for a code (`sites.codes_until`): the
 * latest end among its codes that work now or will; null with none, and
 * then a buyer isn't asked for something nobody can have. One that's used up
 * counts: a checkout left unpaid gives its use back, and nothing tells us.
 */
export function codesUntil(
  coupons: readonly Pick<
    CodeCoupon,
    'active' | 'startsAt' | 'endsAt' | 'maxRedemptions' | 'redeemed'
  >[],
  now = Date.now()
): string | null {
  return coupons
    .filter((one) => !['off', 'ended'].includes(standingOfCode(one, now)))
    .map((one) =>
      one.endsAt ? new Date(Date.parse(one.endsAt)).toISOString() : NO_END
    )
    .reduce<string | null>(
      (latest, end) => (latest === null || end > latest ? end : latest),
      null
    );
}

/**
 * The least Stripe charges a card, in each currency's minor units, where it
 * isn't 50: Buildbase's own list (its commerce/prices.ts).
 */
const LEAST_CHARGE: Record<string, number> = {
  aed: 200,
  czk: 1500,
  dkk: 250,
  gbp: 30,
  hkd: 400,
  huf: 17500,
  mxn: 1000,
  myr: 200,
  nok: 300,
  pln: 200,
  ron: 200,
  sek: 300,
  thb: 1000,
};
export const leastCharge = (currency: string) =>
  LEAST_CHARGE[currency.toLowerCase()] ?? 50;

/** The form for a code, as typed. */
export interface CodeDraft {
  code: string;
  kind: 'percent' | 'amount';
  percent: string;
  amount: string;
  /** The currency an amount off is in. */
  currency: string;
  /** Every product, or only those picked. */
  items: 'all' | 'some';
  itemIds: string[];
  /** How many times in all; '' for no limit. */
  uses: string;
  once: boolean;
  /** A day and time in the browser's zone (DateTimeField); '' for none. */
  startsAt: string;
  endsAt: string;
}

export const newCodeDraft = (currency: string): CodeDraft => ({
  code: '',
  kind: 'percent',
  percent: '10',
  amount: '',
  currency,
  items: 'all',
  itemIds: [],
  uses: '',
  once: true,
  startsAt: '',
  endsAt: '',
});

const two = (n: number) => String(n).padStart(2, '0');

/** A moment as DateTimeField has it, in the browser's zone. */
export function localMoment(iso: string | null): string {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return '';
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** DateTimeField's value as a moment, or null when empty or not one. */
export function momentOf(local: string): string | null {
  const at = local ? new Date(local) : null;
  return at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
}

export const draftOfCode = (
  coupon: CodeCoupon,
  currency: string
): CodeDraft => ({
  code: shownCode(coupon.code),
  kind: coupon.kind,
  percent: coupon.percentBps ? String(coupon.percentBps / 100) : '',
  amount:
    coupon.amount && coupon.currency
      ? amountTyped(coupon.amount, coupon.currency)
      : '',
  currency: coupon.currency?.toLowerCase() ?? currency,
  items: coupon.itemIds.length ? 'some' : 'all',
  itemIds: [...coupon.itemIds],
  uses: coupon.maxRedemptions === null ? '' : String(coupon.maxRedemptions),
  once: coupon.perBuyerOnce,
  startsAt: localMoment(coupon.startsAt),
  endsAt: localMoment(coupon.endsAt),
});

export type CodeProblem =
  'code' | 'taken' | 'percent' | 'amount' | 'items' | 'uses' | 'ends';

const percentOf = (typed: string): number | null => {
  const text = typed.trim().replace(/\s*%$/, '');
  return /^\d{1,2}$/.test(text) && Number(text) >= 1 ? Number(text) : null;
};
const usesOf = (typed: string): number | null => {
  const text = typed.trim();
  const uses = /^\d{1,7}$/.test(text) ? Number(text) : 0;
  return uses >= 1 && uses <= USES_MOST ? uses : null;
};

/** What to put right before a code is saved, in the form's order. */
export function codeProblems(
  draft: CodeDraft,
  {
    taken = [],
    now = Date.now(),
  }: {
    /** The page's other codes, as people know them. */
    taken?: readonly string[];
    now?: number;
  } = {}
): CodeProblem[] {
  const code = cleanCode(draft.code);
  const amount = typedAmount(draft.amount, draft.currency);
  const starts = momentOf(draft.startsAt);
  const ends = momentOf(draft.endsAt);
  const after = Math.max(now, starts ? Date.parse(starts) : 0);
  return [
    ...(code ? [] : (['code'] as const)),
    ...(code && taken.includes(code) ? (['taken'] as const) : []),
    ...(draft.kind === 'percent' && percentOf(draft.percent) === null
      ? (['percent'] as const)
      : []),
    ...(draft.kind === 'amount' && !amount ? (['amount'] as const) : []),
    ...(draft.items === 'some' &&
    (!draft.itemIds.length || draft.itemIds.length > ITEMS_MOST)
      ? (['items'] as const)
      : []),
    ...(draft.uses.trim() && usesOf(draft.uses) === null
      ? (['uses'] as const)
      : []),
    ...(ends && Date.parse(ends) <= after ? (['ends'] as const) : []),
  ];
}

/**
 * The terms Buildbase saves, for a draft with no problems. An amount off
 * asks for an order that leaves something to charge, so it never makes a
 * sale free, whatever it's used on.
 */
export function codeTerms(draft: CodeDraft) {
  const amount =
    draft.kind === 'amount' ? typedAmount(draft.amount, draft.currency) : null;
  return {
    ...(amount === null
      ? { percentBps: (percentOf(draft.percent) ?? 0) * 100 }
      : {
          amount,
          currency: draft.currency.toLowerCase(),
          minSubtotal: amount + leastCharge(draft.currency),
        }),
    itemIds: draft.items === 'some' ? [...new Set(draft.itemIds)] : [],
    maxRedemptions: draft.uses.trim() ? usesOf(draft.uses) : null,
    perBuyerOnce: draft.once,
    startsAt: momentOf(draft.startsAt),
    endsAt: momentOf(draft.endsAt),
  };
}

/**
 * What changed about a code, for Buildbase: only that is sent, so two
 * people changing different things don't undo each other. An amount, its
 * currency and the least order it's for go together.
 */
export function changedTerms(
  coupon: CodeCoupon,
  draft: CodeDraft
): Partial<ReturnType<typeof codeTerms>> {
  const before = codeTerms(draftOfCode(coupon, draft.currency));
  const now = codeTerms(draft);
  const same = (name: string) =>
    JSON.stringify(before[name as keyof typeof before]) ===
    JSON.stringify(now[name as keyof typeof now]);
  const money = ['amount', 'currency', 'minSubtotal'];
  const moneySame = money.every(same);
  return Object.fromEntries(
    Object.entries(now).filter(([name]) =>
      money.includes(name) ? !moneySame : !same(name)
    )
  );
}

/** A new code for Buildbase; its code and kind stay as made. */
export const codeInput = (draft: CodeDraft, siteId: string) => ({
  code: fullCode(siteId, cleanCode(draft.code)),
  kind: draft.kind,
  ...codeTerms(draft),
  active: true,
});

/**
 * Whether a buyer of this can use a code: something with one price. Not a
 * free thing, a tip or pay what you want, where the buyer decides what they
 * pay already.
 */
export const takesCodes = (price: { mode?: PriceMode }) =>
  price.mode !== 'free' && price.mode !== 'pwyw';

/**
 * Whether what a section sells takes a code, as the buy page and the links
 * with a code in them both ask: takesCodes, and not a tip, a membership
 * (its first payment may be a free trial's) or a service whose every
 * package has a deposit. A free claim's press is kept as fixed
 * at 0, so its mode is read with its amount.
 */
export const saleTakesCode = (
  sale: Pick<SaleCard, 'typeKey' | 'priceMode' | 'amount' | 'service'>
) =>
  sale.typeKey !== TIP_TYPE &&
  sale.typeKey !== MEMBERSHIP_TYPE &&
  takesCodes({ mode: modeOf(sale) }) &&
  !serviceOf(sale)?.tiers.every((tier) => tier.depositBps !== null);

/** What a buyer is about to pay for, as a code is checked against it. */
export interface CodeLine {
  itemId: string;
  variantId: string;
  priceId: string;
  /** One of them, in minor units. */
  amount: number;
  quantity: number;
  currency: string;
}

/** Why a code can't be used here, as the buyer reads it. */
export type CodeRefusal =
  | 'unknown'
  | 'not-started'
  | 'ended'
  | 'used-up'
  | 'used-by-you'
  | 'other-product'
  | 'too-much'
  | 'deposit';

const REFUSALS: Record<string, CodeRefusal> = {
  coupon_not_started: 'not-started',
  coupon_expired: 'ended',
  coupon_used_up: 'used-up',
  coupon_used_by_you: 'used-by-you',
  coupon_not_these_items: 'other-product',
  // An amount off asks for an order of more than itself (codeTerms).
  coupon_min_subtotal: 'too-much',
};
/** Turned off, deleted, or anything else: it doesn't work here. */
export const codeRefusal = (problem: unknown): CodeRefusal =>
  (typeof problem === 'string' && REFUSALS[problem]) || 'unknown';

/** A code against a line: what's left to pay, or why it can't be used. */
export type CodeCheck =
  | { off: number; before: number; pay: number; currency: string }
  | { refusal: CodeRefusal };

/**
 * Buildbase's answer to a code check, or null when it isn't one. A code
 * that would leave less than a card can be charged isn't taken.
 */
export function readCodeCheck(body: unknown, line: CodeLine): CodeCheck | null {
  if (typeof body !== 'object' || body === null) return null;
  const { problem, discount, currency } = body as Record<string, unknown>;
  if (problem) return { refusal: codeRefusal(problem) };
  if (
    typeof discount !== 'number' ||
    !Number.isInteger(discount) ||
    discount < 0
  )
    return null;
  if (
    typeof currency === 'string' &&
    currency.toLowerCase() !== line.currency.toLowerCase()
  )
    return { refusal: 'unknown' };
  const before = line.amount * line.quantity;
  const pay = before - discount;
  if (pay < leastCharge(line.currency)) return { refusal: 'too-much' };
  return { off: discount, before, pay, currency: line.currency };
}

/** The refusal of a checkout's code among its problems, or null. */
export function codeRefusedAt(
  problems: readonly { path?: unknown; code?: unknown }[]
): CodeRefusal | null {
  const found = problems.find((one) => one.path === 'couponCode');
  return found ? codeRefusal(found.code) : null;
}

/**
 * The form without its code's fields, for the press's key (buy-nonce.ts):
 * a form drawn again writes the code in capitals and says what it takes
 * off, and it's still the same press. The code itself is in the checkout,
 * which the key is made from too.
 */
export function withoutCode(form: FormData): FormData {
  const rest = new FormData();
  for (const [name, value] of form)
    if (!CODE_FIELDS.has(name)) rest.append(name, value);
  return rest;
}

/** The code box on the buy page, in words. */
export interface CodeBox {
  /** What the box holds. */
  value: string;
  /** What it takes off, or what to know about it. */
  line?: string;
  /** Why it can't be used. */
  problem?: string;
  /** What they'd pay with it, for the press to compare. */
  seen?: number;
}

/** What's used of the SDK's coupons client to read them all. */
export interface CodesApi {
  list(
    workspaceId: string,
    query: { page: number; limit: number },
    signal?: AbortSignal
  ): Promise<{ docs?: unknown[]; hasNextPage?: boolean }>;
}

const isCoupon = (value: unknown): value is CodeCoupon => {
  if (typeof value !== 'object' || value === null) return false;
  const one = value as Record<string, unknown>;
  return (
    typeof one._id === 'string' &&
    typeof one.code === 'string' &&
    (one.kind === 'percent' || one.kind === 'amount')
  );
};

/** Buildbase's coupon, with what an older one leaves out filled in. */
const couponOf = (one: CodeCoupon): CodeCoupon => ({
  _id: one._id,
  code: one.code,
  kind: one.kind,
  percentBps: one.percentBps ?? null,
  amount: one.amount ?? null,
  currency: one.currency ?? null,
  maxRedemptions: one.maxRedemptions ?? null,
  perBuyerOnce: one.perBuyerOnce === true,
  startsAt: one.startsAt ?? null,
  endsAt: one.endsAt ?? null,
  itemIds: Array.isArray(one.itemIds) ? one.itemIds : [],
  active: one.active === true,
  redeemed: one.redeemed ?? 0,
});

export const couponsFrom = (docs: readonly unknown[]): CodeCoupon[] =>
  docs.filter(isCoupon).map(couponOf);

/**
 * Every code of a page, newest first. Buildbase gives at most 100 for one
 * read, so more are read page after page: an old code still working is
 * never left off the list.
 */
export async function readAllCodes(
  api: CodesApi,
  workspaceId: string,
  signal?: AbortSignal
): Promise<CodeCoupon[]> {
  // By id: one made between two reads moves the rest along.
  const found = new Map<string, CodeCoupon>();
  for (let page = 1; page <= 50; page += 1) {
    const read = await api.list(workspaceId, { page, limit: 100 }, signal);
    for (const one of couponsFrom(read.docs ?? [])) found.set(one._id, one);
    if (!read.hasNextPage) break;
  }
  return [...found.values()];
}

/** A page's products on sale now, for links that have a code typed in. */
export interface CodeLink {
  itemId: string;
  title: string;
  /** The buy page's address, without the code. */
  url: string;
}

/** The links a code can go in: products it works on, on sale now. */
export const linksOf = (
  coupon: Pick<CodeCoupon, 'itemIds'>,
  links: readonly CodeLink[]
) =>
  links.filter(
    (one, at) =>
      (!coupon.itemIds.length || coupon.itemIds.includes(one.itemId)) &&
      // On sale in two places on the page, it's one link.
      links.findIndex(({ itemId }) => itemId === one.itemId) === at
  );

/** An address of this site with a code on it; as it was with none. */
export const withCode = (address: string, code: string) =>
  code
    ? `${address}${address.includes('?') ? '&' : '?'}${CODE_FIELD}=${encodeURIComponent(code)}`
    : address;

/** The code an address of this site carries, for a form that asks (GET). */
export const codeIn = (address: string): string | undefined =>
  new URLSearchParams(address.split('?')[1] ?? '').get(CODE_FIELD) ?? undefined;
