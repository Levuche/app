// Made-up selling contexts for the publish checks' tests (#192): one
// page with one section on sale and every check clear, and one way to turn
// on each gate code alone. Every amount and id here is made up.
import assert from 'node:assert/strict';
import type { SellingGateCode } from '../lib/selling-copy.ts';
import type { CallTimes } from '../lib/selling/calls.ts';
import type { DraftBlock, SellingContext } from '../lib/selling/gates.ts';
import {
  membershipText,
  type MembershipTerms,
} from '../lib/selling/memberships.ts';
import { serviceText, type ServiceTerms } from '../lib/selling/services.ts';
import type { ShippingRate } from '../lib/selling/shipped.ts';

/** Made up: no real price or fee is ever written down. */
export const MADE_UP_AMOUNT = 4321;
export const MADE_UP_NEW_AMOUNT = 5432;
export const WORKSPACE = 'a'.repeat(24);

export const sell = { itemId: 'item1', variantId: 'v1', priceId: 'p1' };
/** A call's times, made up: half an hour, in London (#369). */
export const CALL: CallTimes = {
  timeZone: 'Europe/London',
  slotMinutes: 30,
  gapMinutes: 0,
  seats: 1,
  daysAhead: 60,
  cancel: { minutesBefore: 1440, refund: 'full' },
  move: { minutesBefore: 120, maxTimes: 2 },
};

/** The same page selling a download from a Featured product instead. */
export function download(context: SellingContext, ready = true) {
  const item = context.items.item1;
  assert.ok(item);
  item.title = 'Made-up guide';
  item.typeKey = 'download';
  delete item.call;
  item.variants[0].ready = ready;
  const { minutes: _minutes, ...confirmed } = context.confirmations.b1;
  context.confirmations = { b1: { ...confirmed, typeKey: 'download' } };
  return draftOf({ id: 'b1', type: 'featured-pack', props: { sell } });
}

export const sellingBlock = (
  id = 'b1',
  props: unknown = { sell }
): DraftBlock => ({
  id,
  type: 'booking-card',
  props,
});
/** A service with one package and one question, at made-up terms (#348). */
export const madeUpService = (days: number): ServiceTerms => ({
  days,
  tiers: [
    {
      variantId: 'v1',
      priceId: 'p1',
      name: '',
      amount: MADE_UP_AMOUNT,
      depositBps: null,
    },
  ],
  questions: [
    { key: 'brief', label: 'Made-up question?', kind: 'text', required: true },
  ],
});
/** A membership with one tier, at made-up terms (#346). */
export const madeUpMembership = (trialDays: number): MembershipTerms => ({
  trialDays,
  tiers: [
    {
      id: 't1',
      name: 'Made-up tier',
      perks: ['Made-up perk'],
      month: { variantId: 'v1', priceId: 'p1', amount: MADE_UP_AMOUNT },
    },
  ],
});
export const draftOf = (...blocks: DraftBlock[]) => ({ pages: [{ blocks }] });

/** Every check clear: one section on sale. */
export function clear(): SellingContext {
  return {
    workspaceId: WORKSPACE,
    paid: true,
    open: true,
    seller: { canSell: true, payoutsPaused: false },
    holder: true,
    terms: { current: true, version: 'made-up-1' },
    termsAgreed: { version: 'made-up-1', at: '2026-11-02T10:00:00.000Z' },
    confirmations: {
      b1: {
        id: 'c1',
        confirmedAt: '2026-11-03T10:00:00.000Z',
        itemId: 'item1',
        variantId: 'v1',
        priceId: 'p1',
        amount: MADE_UP_AMOUNT,
        currency: 'usd',
        typeKey: 'call',
        minutes: CALL.slotMinutes,
      },
    },
    items: {
      item1: {
        id: 'item1',
        title: 'Made-up call',
        typeKey: 'call',
        call: { ...CALL },
        seller: { type: 'workspace', id: WORKSPACE },
        variants: [
          {
            id: 'v1',
            prices: [{ id: 'p1', currency: 'usd', amount: MADE_UP_AMOUNT }],
            ready: true,
          },
        ],
      },
    },
    policies: { terms: true, refund: true, privacy: true },
    contact: true,
  };
}

/** A made-up shipping rate: flat, for one country. */
export const madeUpRate = (over: Partial<ShippingRate> = {}): ShippingRate => ({
  id: 'r1',
  name: 'Standard',
  amount: 321,
  currency: 'usd',
  countries: ['US'],
  minDays: 3,
  maxDays: 7,
  freeOver: null,
  pickup: false,
  basis: 'flat',
  brackets: [],
  perItem: 0,
  fallback: null,
  ...over,
});

/**
 * Turns the clear context's product into a shipped one (#349) in two sizes
 * at two prices, put on sale, with a rate and a shipping policy: still
 * every check clear.
 */
export function shipped(context: SellingContext) {
  const item = context.items.item1;
  assert.ok(item);
  item.typeKey = 'physical';
  item.ships = { countries: [], packagingGrams: 0 };
  item.variants = [
    {
      id: 'v1',
      prices: [{ id: 'p1', currency: 'usd', amount: MADE_UP_AMOUNT }],
    },
    {
      id: 'v2',
      prices: [{ id: 'p2', currency: 'usd', amount: MADE_UP_NEW_AMOUNT }],
    },
  ];
  context.confirmations = {
    b1: {
      ...context.confirmations.b1,
      typeKey: 'physical',
      choices: `v1:p1:${MADE_UP_AMOUNT},v2:p2:${MADE_UP_NEW_AMOUNT}`,
    },
  };
  context.shipping = {
    countries: ['US', 'CA'],
    packagingGrams: 0,
    rates: [madeUpRate()],
  };
  context.policies = { ...context.policies, shipping: true };
}

/**
 * One way to turn on each code with everything else clear, and only that
 * code: the contract test (publish-gates.test.ts) reuses the same list.
 */
export const ONLY: Record<
  SellingGateCode,
  (context: SellingContext) => ReturnType<typeof draftOf>
> = {
  'page-not-paid': (context) => {
    context.paid = false;
    return draftOf(sellingBlock());
  },
  'selling-off': (context) => {
    context.open = false;
    return draftOf(sellingBlock());
  },
  'seller-not-ready': (context) => {
    context.seller = { canSell: false, payoutsPaused: false };
    return draftOf(sellingBlock());
  },
  'holder-missing': (context) => {
    context.holder = false;
    return draftOf(sellingBlock());
  },
  'terms-stale': (context) => {
    context.terms = { current: false, reason: 'new-version', version: 'v2' };
    return draftOf(sellingBlock());
  },
  'section-unconfirmed': (context) => {
    context.confirmations = {};
    return draftOf(sellingBlock());
  },
  'price-changed': (context) => {
    const item = context.items.item1;
    assert.ok(item);
    item.variants[0].prices[0].amount = MADE_UP_NEW_AMOUNT;
    return draftOf(sellingBlock());
  },
  'choices-changed': (context) => {
    // A shipped product (#349) whose second size costs more than its press.
    shipped(context);
    const item = context.items.item1;
    assert.ok(item);
    item.variants[1].prices[0].amount = MADE_UP_NEW_AMOUNT + 1;
    return draftOf({ id: 'b1', type: 'featured-pack', props: { sell } });
  },
  'shipping-missing': (context) => {
    // A shipped product with no rate that reaches a buyer.
    shipped(context);
    assert.ok(context.shipping);
    context.shipping.rates = [];
    return draftOf({ id: 'b1', type: 'featured-pack', props: { sell } });
  },
  'product-gone': (context) => {
    context.items = { item1: null };
    return draftOf(sellingBlock());
  },
  'length-changed': (context) => {
    const item = context.items.item1;
    assert.ok(item?.call);
    item.call = { ...item.call, slotMinutes: 45 };
    return draftOf(sellingBlock());
  },
  'product-empty': (context) => download(context, false),
  'call-place': (context) => {
    // A call with no meeting link or place yet (#369).
    const item = context.items.item1;
    assert.ok(item);
    item.variants[0].ready = false;
    return draftOf(sellingBlock());
  },
  'free-countries': (context) => {
    // A Free download (#365) whose free item is limited to some countries.
    const item = context.items.item1;
    assert.ok(item);
    delete item.call;
    item.typeKey = 'free-download';
    item.buyerCountries = ['US'];
    item.variants[0].prices[0] = {
      id: 'p1',
      currency: 'usd',
      amount: null,
      mode: 'free',
    };
    context.confirmations = {
      b1: {
        ...context.confirmations.b1,
        amount: 0,
        priceMode: 'free',
        typeKey: 'free-download',
        minutes: null,
      },
    };
    return draftOf({ id: 'b1', type: 'lead-magnet', props: { sell } });
  },
  'tip-amounts': (context) => {
    // A Tip jar (#361) selling a pay what you want tip, with an amount
    // below its least: made up, like every amount here.
    const item = context.items.item1;
    assert.ok(item);
    item.typeKey = 'tip';
    delete item.call;
    item.variants[0].prices[0] = {
      id: 'p1',
      currency: 'usd',
      amount: null,
      mode: 'pwyw',
      minimum: MADE_UP_AMOUNT,
      suggested: null,
      maximum: null,
    };
    return draftOf({
      id: 'b1',
      type: 'tip-jar',
      props: { sell, amounts: [MADE_UP_AMOUNT - 1, MADE_UP_AMOUNT] },
    });
  },
  'service-setup': (context) => {
    // A Service (#348) whose item has no delivery time yet: made up.
    const item = context.items.item1;
    assert.ok(item);
    item.typeKey = 'service';
    item.service = null;
    return draftOf({ id: 'b1', type: 'service-card', props: { sell } });
  },
  'service-changed': (context) => {
    // Its delivery time changed since the press; its price didn't.
    const item = context.items.item1;
    assert.ok(item);
    item.typeKey = 'service';
    item.service = madeUpService(9);
    context.confirmations = {
      b1: {
        ...context.confirmations.b1,
        typeKey: 'service',
        service: serviceText(madeUpService(7)),
      },
    };
    return draftOf({ id: 'b1', type: 'service-card', props: { sell } });
  },
  'membership-setup': (context) => {
    // A Membership (#346) whose item a page can't sell yet: made up.
    const item = context.items.item1;
    assert.ok(item);
    item.typeKey = 'membership';
    item.membership = null;
    return draftOf({ id: 'b1', type: 'pricing-table', props: { sell } });
  },
  'membership-changed': (context) => {
    // Its free trial changed since the press; its first price didn't.
    const item = context.items.item1;
    assert.ok(item);
    item.typeKey = 'membership';
    item.membership = madeUpMembership(14);
    context.confirmations = {
      b1: {
        ...context.confirmations.b1,
        typeKey: 'membership',
        membership: membershipText(madeUpMembership(7)),
      },
    };
    return draftOf({ id: 'b1', type: 'pricing-table', props: { sell } });
  },
  'policies-missing': (context) => {
    context.policies = { terms: true, refund: false, privacy: true };
    return draftOf(sellingBlock());
  },
  'seller-contact-missing': (context) => {
    context.contact = false;
    return draftOf(sellingBlock());
  },
  'sell-kind': () =>
    draftOf(sellingBlock('b1', { sell: { planVersionId: 'plan1' } })),
  'not-offered': () =>
    draftOf(sellingBlock(), {
      id: 'r1',
      type: 'review-summary',
      props: {},
    }),
};
