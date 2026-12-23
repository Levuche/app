// Made-up selling contexts for the publish checks' tests (#192): one
// page with one section on sale and every check clear, and one way to turn
// on each gate code alone. Every amount and id here is made up.
import assert from 'node:assert/strict';
import type { SellingGateCode } from '../lib/selling-copy.ts';
import type { DraftBlock, SellingContext } from '../lib/selling/gates.ts';
import { serviceText, type ServiceTerms } from '../lib/selling/services.ts';

/** Made up: no real price or fee is ever written down. */
export const MADE_UP_AMOUNT = 4321;
export const MADE_UP_NEW_AMOUNT = 5432;
export const WORKSPACE = 'a'.repeat(24);

export const sell = { itemId: 'item1', variantId: 'v1', priceId: 'p1' };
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
        typeKey: 'download',
      },
    },
    items: {
      item1: {
        id: 'item1',
        title: 'Made-up guide',
        typeKey: 'download',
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
    packs: { known: true, owned: [] },
  };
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
  'product-gone': (context) => {
    context.items = { item1: null };
    return draftOf(sellingBlock());
  },
  'product-empty': (context) => {
    const item = context.items.item1;
    assert.ok(item);
    item.variants[0].ready = false;
    return draftOf(sellingBlock());
  },
  'free-countries': (context) => {
    // A Free download (#365) whose free item is limited to some countries.
    const item = context.items.item1;
    assert.ok(item);
    item.buyerCountries = ['US'];
    item.variants[0].prices[0] = {
      id: 'p1',
      currency: 'usd',
      amount: null,
      mode: 'free',
    };
    context.confirmations = {
      b1: { ...context.confirmations.b1, amount: 0, priceMode: 'free' },
    };
    return draftOf({ id: 'b1', type: 'lead-magnet', props: { sell } });
  },
  'tip-amounts': (context) => {
    // A Tip jar (#361) selling a pay what you want tip, with an amount
    // below its least: made up, like every amount here.
    const item = context.items.item1;
    assert.ok(item);
    item.typeKey = 'tip';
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
  'pack-missing': () =>
    draftOf(sellingBlock(), { id: 'r1', type: 'repo-card', props: {} }),
};
