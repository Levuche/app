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
  ONLY,
  sellingBlock,
} from '../../test/selling-gates.ts';
import type { SellingContext, SellingGate } from './gates.ts';

const {
  gateLine,
  needsSellingCheck,
  packsContext,
  packSections,
  packsHeldBack,
  packsOwnedOf,
  salesSeen,
  sellingGates,
  sellingRefusal,
  sellingSections,
} = await import('./gates.ts');
const { SELLING_GATES } = await import('../selling-copy.ts');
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
    // A player kept from before packs (rule 15, pack_grants) is free.
    { id: 'p', type: 'spotify-embed', props: {} }
  );
  free.kept = ['p'];
  assert.equal(needsSellingCheck(free), false);
  assert.deepEqual(sellingSections(free), []);
  assert.deepEqual(packSections(free), []);
  assert.deepEqual(sellingGates(free, null), { state: 'free' });
  assert.deepEqual(sellingGates(free, clear()), { state: 'free' });
  assert.equal(sellingRefusal({ state: 'free' }), null);
  assert.equal(salesSeen({ state: 'free' }), '');
  // YouTube, calendars, tickets and booking pages are free sections.
  for (const type of [
    'youtube-video',
    'calendar-embed',
    'ticket-embed',
    'booking-embed',
  ])
    assert.equal(
      needsSellingCheck(draftOf({ id: 'x', type, props: {} })),
      false,
      type
    );
});

test('a player is kept by its own section only: a copy needs the pack', () => {
  const draft = draftOf(
    { id: 'kept', type: 'spotify-embed', props: {} },
    { id: 'copy', type: 'spotify-embed', props: {} }
  );
  draft.kept = ['kept'];
  assert.deepEqual(
    packSections(draft).map((one) => [one.blockId, one.pack]),
    [['copy', 'media']]
  );
  // Nothing kept: both need the Media pack, as any new player does.
  assert.equal(packSections({ ...draft, kept: undefined }).length, 2);
});

test('the editor checks pack sections with the packs it shows, reading nothing more', () => {
  const shown = (owned: boolean | null) =>
    (['growth', 'media', 'feeds', 'developer'] as const).map((pack) => ({
      pack,
      owned: pack === 'growth' ? owned : false,
    }));
  assert.deepEqual(packsOwnedOf(shown(true)), {
    known: true,
    owned: ['growth'],
  });
  assert.deepEqual(packsOwnedOf(shown(null)), { known: false });
  assert.deepEqual(packsOwnedOf([]), { known: false });

  const draft = draftOf(
    { id: 't', type: 'timeline', props: {} },
    { id: 'x', type: 'text-block', props: { text: 'Hi' } }
  );
  const without = packsContext('w', packsOwnedOf(shown(false)));
  assert.deepEqual(codes(gatesOf(draft, without)), ['pack-missing']);
  assert.deepEqual([...packsHeldBack(draft, without.packs)], [['t', 'growth']]);
  const bought = packsContext('w', packsOwnedOf(shown(true)));
  assert.deepEqual(gatesOf(draft, bought), []);
  assert.deepEqual([...packsHeldBack(draft, bought.packs)], []);
  // Not known: nothing publishes, every pack section reads as held back.
  const unknown = packsContext('w', { known: false });
  assert.deepEqual(sellingGates(draft, unknown), { state: 'cant-check' });
  assert.equal(packsHeldBack(draft, unknown.packs).size, 1);
});

test('a pack section’s line: Buy with the price, or only Remove while its pack isn’t on sale', async () => {
  const { SECTION_PACK_WORDS } = await import('../selling-copy.ts');
  const words = SECTION_PACK_WORDS.needsAFix['pack-missing'];
  const price = formatPrice({ amount: MADE_UP_AMOUNT, currency: 'usd' });
  const growth = gateLine(
    {
      code: 'pack-missing',
      blockId: 't',
      section: 'Timeline',
      pack: 'growth',
    },
    { workspaceId: 'w', prices: { packs: { growth: price } } }
  );
  assert.equal(growth.line, words.line('Timeline', 'Growth'));
  assert.equal(growth.fix, words.fix('Growth', price));
  assert.deepEqual(growth.remove, { label: words.remove, blockId: 't' });
  const media = gateLine(
    { code: 'pack-missing', blockId: 'r', section: 'Reel grid', pack: 'media' },
    { workspaceId: 'w', prices: { packs: { media: price } } }
  );
  assert.equal(media.line, words.lineNotOnSale('Reel grid', 'Media'));
  assert.equal(media.fix, words.remove);
  assert.deepEqual(media.remove, { label: words.remove, blockId: 'r' });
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
      product: 'Made-up guide',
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
      ].includes(code)
    )
      assert.deepEqual([gate.blockId, gate.section], [null, null], code);
    else if (code === 'pack-missing')
      assert.deepEqual([gate.blockId, gate.pack], ['r1', 'media']);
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
    { id: 'r1', type: 'reel-grid', props: {} },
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
  const draft = draftOf({ id: 'r1', type: 'reel-grid', props: {} });
  assert.deepEqual(codes(gatesOf(draft, context)), ['pack-missing']);
  context.packs = { known: true, owned: ['media'] };
  assert.deepEqual(gatesOf(draft, context), []);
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
    sellingGates(draftOf({ id: 'r1', type: 'reel-grid', props: {} }), packs),
    { state: 'cant-check' }
  );
  assert.equal(sellingRefusal({ state: 'cant-check' }), 'selling-cant-check');
});
