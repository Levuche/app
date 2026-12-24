// The selling publish checks (gates.ts, #192): every code turns on and off
// on its own, a page of free sections is `free` with nothing to read, and
// anything the check can't answer fails closed. Pure, so no database. Every
// amount and id here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../test/load-ui.ts';
import {
  clear,
  draftOf,
  MADE_UP_AMOUNT,
  MADE_UP_NEW_AMOUNT,
  madeUpService,
  ONLY,
  sell,
  sellingBlock,
} from '../../test/selling-gates.ts';
import type { SellingContext, SellingGate } from './gates.ts';

const {
  KEPT_FREE,
  needsSellingCheck,
  packSections,
  salesSeen,
  sellingGates,
  sellingRefusal,
  sellingSections,
} = await import('./gates.ts');
const { CREATOR_SELLING_WORDS, SELLING_GATES } =
  await import('../selling-copy.ts');
const { serviceText } = await import('./services.ts');
const { formatPrice } = await import('../billing.ts');

const codes = (gates: SellingGate[]) => gates.map((gate) => gate.code);

function gatesOf(
  draft: ReturnType<typeof draftOf>,
  context: SellingContext
): SellingGate[] {
  const check = sellingGates(draft, context);
  assert.equal(check.state, 'checked');
  return check.state === 'checked' ? check.gates : [];
}

test('a page of free sections is free, with or without a context', () => {
  const free = draftOf(
    { id: 't', type: 'text-block', props: { text: 'Hi' } },
    // A booking card that sells nothing is a free section.
    { id: 'k', type: 'booking-card', props: { title: 'Book' } },
    { id: 'n', type: 'booking-card', props: { sell: null } },
    // The players a pasted link adds stay free (rule 15).
    { id: 'p', type: 'spotify-embed', props: {} }
  );
  assert.equal(needsSellingCheck(free), false);
  assert.deepEqual(sellingSections(free), []);
  assert.deepEqual(packSections(free), []);
  assert.deepEqual(sellingGates(free, null), { state: 'free' });
  assert.deepEqual(sellingGates(free, clear()), { state: 'free' });
  assert.equal(sellingRefusal({ state: 'free' }), null);
  assert.equal(salesSeen({ state: 'free' }), '');
  for (const type of KEPT_FREE)
    assert.equal(
      needsSellingCheck(draftOf({ id: 'x', type, props: {} })),
      false
    );
});

test('every check clear: one row on sale, nothing held back', () => {
  const check = sellingGates(draftOf(sellingBlock()), clear());
  assert.equal(check.state, 'checked');
  if (check.state !== 'checked') return;
  assert.deepEqual(check.gates, []);
  assert.equal(check.payoutsPaused, false);
  assert.deepEqual(check.sales, [
    {
      blockId: 'b1',
      section: check.sales[0].section,
      product: 'Made-up call',
      price: formatPrice({ amount: MADE_UP_AMOUNT, currency: 'usd' }),
      amount: MADE_UP_AMOUNT,
      currency: 'usd',
      confirmationId: 'c1',
    },
  ]);
  assert.ok(check.sales[0].section);
  assert.equal(sellingRefusal(check), null);
  assert.equal(salesSeen(check), 'c1');
});

test('a service on sale reads "From" its least when its packages differ (#348)', () => {
  // Two packages at two made-up prices, put on sale as they are now.
  const service = (large: number) => {
    const context = clear();
    const item = context.items.item1;
    assert.ok(item);
    const terms = madeUpService(7);
    terms.tiers = [
      { ...terms.tiers[0], name: 'Small' },
      {
        variantId: 'v2',
        priceId: 'p2',
        name: 'Large',
        amount: large,
        depositBps: null,
      },
    ];
    item.title = 'Made-up service';
    item.typeKey = 'service';
    delete item.call;
    item.service = terms;
    item.variants = [
      item.variants[0],
      {
        id: 'v2',
        prices: [{ id: 'p2', currency: 'usd', amount: large }],
        ready: true,
      },
    ];
    const { minutes: _minutes, ...confirmed } = context.confirmations.b1;
    context.confirmations = {
      b1: { ...confirmed, typeKey: 'service', service: serviceText(terms) },
    };
    const check = sellingGates(
      draftOf({ id: 'b1', type: 'service-card', props: { sell } }),
      context
    );
    assert.equal(check.state, 'checked');
    if (check.state !== 'checked') return null;
    assert.deepEqual(check.gates, []);
    return check.sales[0];
  };
  const least = formatPrice({ amount: MADE_UP_AMOUNT, currency: 'usd' });
  // As the section's list and its sale card say it.
  assert.equal(
    service(MADE_UP_NEW_AMOUNT)?.price,
    CREATOR_SELLING_WORDS.price.from(least)
  );
  // The amount a publish records is still the picked package's.
  assert.equal(service(MADE_UP_NEW_AMOUNT)?.amount, MADE_UP_AMOUNT);
  // Packages at one price read as that price.
  assert.equal(service(MADE_UP_AMOUNT)?.price, least);
});

test('each code turns on alone, and off again', () => {
  assert.deepEqual(Object.keys(ONLY).sort(), [...SELLING_GATES].sort());
  for (const code of SELLING_GATES) {
    const context = clear();
    const draft = ONLY[code](context);
    assert.deepEqual(codes(gatesOf(draft, context)), [code], code);
    assert.equal(
      sellingRefusal(sellingGates(draft, context)),
      `selling-${code}`,
      code
    );
  }
});

test('page lines name no section; section lines name theirs', () => {
  for (const code of SELLING_GATES) {
    const context = clear();
    const [gate] = gatesOf(ONLY[code](context), context);
    if (
      [
        'page-not-paid',
        'seller-not-ready',
        'holder-missing',
        'terms-stale',
        'policies-missing',
        'seller-contact-missing',
      ].includes(code)
    )
      assert.deepEqual([gate.blockId, gate.section], [null, null], code);
    else if (code === 'pack-missing')
      assert.deepEqual([gate.blockId, gate.pack], ['r1', 'developer']);
    else assert.equal(gate.blockId, 'b1', code);
  }
});

test('price-changed says the price now, and the summary waits for it', () => {
  const context = clear();
  const [gate] = gatesOf(ONLY['price-changed'](context), context);
  assert.equal(
    gate.newPrice,
    formatPrice({ amount: MADE_UP_NEW_AMOUNT, currency: 'usd' })
  );
  // A retired price, the variant selling at another one now, is the same.
  const retired = clear();
  retired.items.item1?.variants[0].prices.splice(0, 1, {
    id: 'p2',
    currency: 'usd',
    amount: MADE_UP_NEW_AMOUNT,
  });
  assert.deepEqual(codes(gatesOf(draftOf(sellingBlock()), retired)), [
    'price-changed',
  ]);
  // Another product than the one confirmed asks for a new confirmation.
  const other = clear();
  const confirmed = other.confirmations.b1;
  other.confirmations = { b1: { ...confirmed, itemId: 'item9' } };
  assert.deepEqual(codes(gatesOf(draftOf(sellingBlock()), other)), [
    'section-unconfirmed',
  ]);
});

test('a product that is gone, another seller’s or no sell at all', () => {
  const gone = clear();
  gone.items.item1?.variants.splice(0);
  assert.deepEqual(codes(gatesOf(draftOf(sellingBlock()), gone)), [
    'product-gone',
  ]);
  const theirs = clear();
  const item = theirs.items.item1;
  assert.ok(item);
  item.seller = { type: 'workspace', id: 'b'.repeat(24) };
  assert.deepEqual(codes(gatesOf(draftOf(sellingBlock()), theirs)), [
    'sell-kind',
  ]);
  const credits = clear();
  assert.deepEqual(
    codes(
      gatesOf(
        draftOf(sellingBlock('b1', { sell: { creditPackageId: 'cr1' } })),
        credits
      )
    ),
    ['sell-kind']
  );
  // A selling section before Put on sale.
  const fresh = clear();
  assert.deepEqual(
    codes(
      gatesOf(draftOf({ id: 'b1', type: 'pricing-table', props: {} }), fresh)
    ),
    ['section-unconfirmed']
  );
});

test('a seller that can’t sell isn’t also asked for its holder', () => {
  const context = clear();
  context.seller = null;
  context.holder = false;
  assert.deepEqual(codes(gatesOf(draftOf(sellingBlock()), context)), [
    'seller-not-ready',
  ]);
});

test('payouts paused only warns', () => {
  const context = clear();
  context.seller = { canSell: true, payoutsPaused: true };
  const check = sellingGates(draftOf(sellingBlock()), context);
  assert.equal(check.state, 'checked');
  if (check.state !== 'checked') return;
  assert.deepEqual(check.gates, []);
  assert.equal(check.payoutsPaused, true);
  assert.equal(sellingRefusal(check), null);
});

test('lines come in the gate table’s order, sections in page order', () => {
  const context = clear();
  context.paid = false;
  context.policies.privacy = false;
  context.confirmations = {};
  const draft = draftOf(
    { id: 'r1', type: 'contribution-graph', props: {} },
    sellingBlock('b1'),
    sellingBlock('b2')
  );
  const gates = gatesOf(draft, context);
  assert.deepEqual(codes(gates), [
    'page-not-paid',
    'section-unconfirmed',
    'section-unconfirmed',
    'policies-missing',
    'pack-missing',
  ]);
  assert.deepEqual(
    gates
      .filter((gate) => gate.code === 'section-unconfirmed')
      .map((gate) => gate.blockId),
    ['b1', 'b2']
  );
});

test('a page with only pack sections asks only about packs', () => {
  const context = clear();
  context.paid = false;
  context.open = false;
  context.seller = null;
  const draft = draftOf({ id: 'r1', type: 'contribution-graph', props: {} });
  assert.deepEqual(codes(gatesOf(draft, context)), ['pack-missing']);
  context.packs = { known: true, owned: ['developer'] };
  assert.deepEqual(gatesOf(draft, context), []);
});

test('Top picks sells nothing here, so it asks for no selling check (#1011)', () => {
  // It's in ui's selling group, but only links to other sites.
  const picks = {
    id: 't1',
    type: 'top-picks',
    props: { picks: [{ name: 'A kiln', href: 'https://example.com/kiln' }] },
  };
  assert.deepEqual(sellingSections(draftOf(picks)), []);
  assert.equal(needsSellingCheck(draftOf(picks)), false);
  // One in that group that isn't offered still counts.
  assert.equal(
    sellingSections(draftOf({ id: 'c1', type: 'course-card', props: {} }))
      .length,
    1
  );
});

test('anything the check can’t answer fails closed', () => {
  const draft = draftOf(sellingBlock());
  assert.deepEqual(sellingGates(draft, null), { state: 'cant-check' });
  // A section added since the context was read: its item wasn't read.
  const unread = clear();
  unread.items = {};
  assert.deepEqual(sellingGates(draft, unread), { state: 'cant-check' });
  // Packs the entitlement couldn't say.
  const packs = clear();
  packs.packs = { known: false };
  assert.deepEqual(
    sellingGates(
      draftOf({ id: 'r1', type: 'contribution-graph', props: {} }),
      packs
    ),
    { state: 'cant-check' }
  );
  assert.equal(sellingRefusal({ state: 'cant-check' }), 'selling-cant-check');
});

test('groupGates puts the page-wide lines first, then each section', async () => {
  const { groupGates } = await import('./gates.ts');
  const groups = groupGates([
    { code: 'selling-off', blockId: 'b1', section: null },
    { code: 'section-unconfirmed', blockId: 'b1', section: 'Featured product' },
    { code: 'policies-missing', blockId: null, section: null },
    { code: 'product-empty', blockId: 'b2', section: 'Product list' },
    { code: 'pack-missing', blockId: 'b1', section: 'Featured product' },
  ]);
  assert.deepEqual(
    groups.map((group) => [group.section, group.gates.map((g) => g.code)]),
    [
      [null, ['selling-off', 'policies-missing']],
      ['Featured product', ['section-unconfirmed', 'pack-missing']],
      ['Product list', ['product-empty']],
    ]
  );
  assert.deepEqual(groupGates([]), []);
});
