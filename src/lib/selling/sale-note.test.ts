// A selling section before it's on sale (#193): what it keeps on a save,
// what its panel leaves to the product, the note the editor and the
// Publish screen show, and the 403 an agent's call to a selling write
// gets. Pure, so no database. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../test/load-ui.ts';

const { blockPanel, savedProps, settingsProblems, PRODUCT_SETTINGS } =
  await import('../blocks.ts');
const { addedByAgents, saleNote } = await import('./sale-note.ts');
const { refuseAgentRequest } = await import('./person-only.ts');
const { CREATOR_SELLING_WORDS } = await import('../selling-copy.ts');

/** Made up: a sell ref names no real product. */
const SELL = { itemId: 'item1', variantId: 'v1', priceId: 'p1' };

test('a selling section’s panel leaves its product’s settings out', () => {
  const panel = blockPanel('featured-pack');
  assert.ok(panel);
  assert.equal(panel.label, CREATOR_SELLING_WORDS.section.name);
  const names = panel.settings.map((field) => field.name);
  assert.ok(names.includes('title'));
  for (const name of [...PRODUCT_SETTINGS, 'sell', 'sellLabels'])
    assert.equal(names.includes(name), false, name);
});

test('a save keeps the saved product, and can’t set or drop one (rule 12)', () => {
  const OTHER = { itemId: 'item2', variantId: 'v2', priceId: 'p2' };
  const saved = { title: 'Guide', sell: SELL };
  // A panel edit or an agent's change: the product stays as saved, whatever
  // the edit carries.
  assert.deepEqual(
    savedProps('featured-pack', { title: 'New title', sell: OTHER }, saved),
    { title: 'New title', sell: SELL }
  );
  assert.deepEqual(savedProps('featured-pack', { title: 'New title' }, saved), {
    title: 'New title',
    sell: SELL,
  });
  // Round trip: what a save gives back, saved again, is the same.
  const once = savedProps(
    'featured-pack',
    { title: 'Guide', ribbon: 'New' },
    saved
  );
  assert.deepEqual(savedProps('featured-pack', once, once), once);
  // A section that never had one can't get one from an edit.
  assert.deepEqual(
    savedProps(
      'featured-pack',
      { title: 'Guide', sell: OTHER },
      { title: 'x' }
    ),
    { title: 'Guide' }
  );
});

test('every save keeps the sell the creator picked (rule 12)', () => {
  assert.deepEqual(
    savedProps('featured-pack', { title: 'Guide', sell: SELL, price: 'x' }),
    { title: 'Guide', sell: SELL }
  );
  // A section of the editor's that can sell keeps it too.
  assert.deepEqual(savedProps('booking-card', { title: 'Call', sell: SELL }), {
    title: 'Call',
    sell: SELL,
  });
  // A section that can't sell has no sell to keep.
  assert.deepEqual(savedProps('text-block', { text: 'Hi', sell: SELL }), {
    text: 'Hi',
  });
});

test('an agent’s sell, price or checkout link is a problem, in words', () => {
  for (const [type, props] of [
    ['featured-pack', { sell: SELL }],
    ['featured-pack', { sell: null }],
    ['featured-pack', { price: 'Made-up price' }],
    ['featured-pack', { href: 'https://shop.example' }],
    ['booking-card', { sell: SELL }],
  ] as const) {
    const [name] = Object.keys(props);
    assert.deepEqual(
      settingsProblems(type, props),
      [CREATOR_SELLING_WORDS.agent.creatorsSetting(name)],
      `${type} ${name}`
    );
  }
  assert.deepEqual(settingsProblems('featured-pack', { title: 'Guide' }), []);
});

test('the note says not on sale, and who added it', () => {
  const words = CREATOR_SELLING_WORDS.saleCard;
  const waiting = { type: 'featured-pack', props: { title: 'Guide' } };
  assert.equal(saleNote(waiting, true), words.addedByAssistant);
  assert.equal(saleNote(waiting, false), words.notOnSaleYet);
  // A picked product isn't on sale yet: only a Put on sale that holds is.
  const picked = { type: 'featured-pack', props: { sell: SELL } };
  assert.equal(saleNote(picked, true), words.addedByAssistant);
  assert.equal(saleNote(picked, false), words.notOnSaleYet);
  assert.equal(saleNote(picked, true, true), null);
  assert.equal(saleNote({ type: 'text-block', props: {} }, true), null);
  const change = (blockId: string | null, action: 'added' | 'changed') => ({
    pageId: 'p',
    blockId,
    blockType: 'featured-pack',
    action,
    clientId: 'c1',
    changedAt: '2026-01-01T00:00:00.000Z',
  });
  assert.deepEqual(
    [
      ...addedByAgents([
        change('a', 'added'),
        change('b', 'changed'),
        change(null, 'added'),
      ]),
    ],
    ['a']
  );
});

test('a selling write sent with an agent’s token answers 403', async () => {
  const agent = refuseAgentRequest(
    new Request('https://app.example/api/sites/x/sale-card', {
      method: 'POST',
      headers: { Authorization: 'Bearer made-up-token' },
    })
  );
  assert.ok(agent);
  assert.equal(agent.status, 403);
  assert.equal((await agent.json()).error, 'agent_refused');
  assert.equal(
    refuseAgentRequest(
      new Request('https://app.example/api/sites/x/sale-card', {
        method: 'POST',
      })
    ),
    null
  );
});
