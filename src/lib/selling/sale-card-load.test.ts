// The sale card's lines are in the product's own currency (#189): the
// split loadSaleCard works out, and the SaleSplit lines drawn from it, use
// the currency of the price the section sells, with its own decimals (yen
// has none). Every price, rule and estimate here is MADE UP, not Levuche's
// fee. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import '../../test/load-ui.ts';

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { SaleSplit } = await import('@levuche/ui');
const { loadSaleCard } = await import('./sale-card-load.ts');

/** No Put on sale press yet: the one query the card makes finds none. */
const NO_PRESSES = {
  prepare: () => ({ bind: () => ({ first: async () => null }) }),
} as unknown as D1Database;

const WORKSPACE = 'ws-sale-card';
const ITEM_ID = '000000000000000000000001';
const SELL = { itemId: ITEM_ID, variantId: 'default', priceId: 'p1' };

/** MADE UP: a download sold in `currency` for `amount` minor units. */
const item = (currency: string, amount: number) => ({
  id: ITEM_ID,
  title: 'Test pack',
  typeKey: 'download',
  seller: { type: 'workspace', id: WORKSPACE },
  variants: [{ id: 'default', prices: [{ id: 'p1', currency, amount }] }],
});

const load = (
  currency: string,
  amount: number,
  estimate: Record<string, unknown> | null
) =>
  loadSaleCard({
    db: NO_PRESSES,
    workspaceId: WORKSPACE,
    siteId: 'site-1',
    block: { id: 'b1', type: 'featured-pack', props: { sell: SELL } },
    sources: {
      item: async () => item(currency, amount),
      // MADE UP: a percentage only, so it fits a sale in any currency.
      feeRule: async () => ({
        percentBps: 777,
        fixed: [],
        minimum: [],
        maximum: [],
      }),
      termsVersions: () => [
        {
          version: '1',
          effectiveAt: '2026-01-01T00:00:00.000Z',
          textHash: 'a'.repeat(64),
          announcedAt: '2025-12-01T00:00:00.000Z',
          changes: [],
        },
      ],
      shipping: async () => null,
    },
    env: estimate ? { STRIPE_FEE_ESTIMATE: JSON.stringify(estimate) } : {},
    now: new Date('2026-12-15T00:00:00.000Z'),
  });

test('a yen product’s card splits and shows in yen, with no decimals', async () => {
  const card = await load('JPY', 1000, {
    percentBps: 333,
    fixedMinor: 0,
    currency: 'usd',
  });
  assert.ok('ok' in card, JSON.stringify(card));
  assert.equal(card.ok.shown.card.currency, 'jpy');
  assert.equal(card.ok.split.currency, 'jpy');
  // 1000 yen × 777 bps = 77.7 → 78; × 333 bps = 33.3 → 33: whole yen.
  assert.deepEqual(
    [
      card.ok.split.buyerPays,
      card.ok.split.fee,
      card.ok.split.stripeFee,
      card.ok.split.creatorGets,
    ],
    [1000, 78, 33, 889]
  );
  const html = renderToStaticMarkup(
    createElement(SaleSplit, {
      split: { ...card.ok.split, free: false },
      locale: 'en-US',
    })
  );
  assert.match(html, /¥1,000/);
  assert.match(html, /¥889/);
  assert.doesNotMatch(html, /\$|¥\d[\d,]*\.\d/);
});

test('a dollar product’s card splits and shows in dollars', async () => {
  const card = await load('USD', 1200, {
    percentBps: 333,
    fixedMinor: 30,
    currency: 'usd',
  });
  assert.ok('ok' in card, JSON.stringify(card));
  assert.equal(card.ok.split.currency, 'usd');
  const html = renderToStaticMarkup(
    createElement(SaleSplit, {
      split: { ...card.ok.split, free: false },
      locale: 'en-US',
    })
  );
  assert.match(html, /\$12\.00/);
});

test('an estimate with a fixed part in another currency makes no lines', async () => {
  // MADE UP: a fixed part in dollars can't be taken from a yen sale.
  assert.deepEqual(
    await load('JPY', 1000, {
      percentBps: 333,
      fixedMinor: 30,
      currency: 'usd',
    }),
    { missing: 'no-fees' }
  );
});

test('with no estimate set, the card still has its lines (production sets none)', async () => {
  const card = await load('USD', 1000, null);
  assert.ok('ok' in card, JSON.stringify(card));
  assert.equal(card.ok.split.currency, 'usd');
});
