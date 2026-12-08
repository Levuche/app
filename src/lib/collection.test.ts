// The collection section (C8): offered in the editor, filled in by hand,
// and counted as selling once an item is tied to a product. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const {
  EDITOR_BLOCKS,
  blockPanel,
  detailsKind,
  readyProps,
  savedProps,
  sellsProduct,
  settingsProblems,
} = await import('./blocks.ts');
const { Collection } = await import('@levuche/ui');

const PRODUCT = { itemId: 'item_1', variantId: 'var_1', priceId: 'price_1' };

const ITEMS = [
  {
    title: 'Travel presets',
    detail: 'Twelve looks for sunny days.',
    price: { value: '$19', was: '$29' },
    href: 'https://example.com/presets',
    tag: { text: 'New' },
  },
  { title: 'Editing course', href: 'https://example.com/course' },
];

test('the collection is offered, with its items filled in by hand', () => {
  assert.ok((EDITOR_BLOCKS as readonly string[]).includes('collection'));
  const panel = blockPanel('collection');
  assert.equal(panel?.label, 'Collection');
  /** The names of a list's or group's own fields on the panel. */
  const inside = (name: string) => {
    const field = panel?.settings.find((f) => f.name === name);
    return field && 'fields' in field && field.fields
      ? field.fields.map((f) => f.name)
      : [];
  };
  const names = inside('items');
  // Every shared card group an item takes is on the panel.
  for (const name of ['price', 'href', 'opens', 'actions', 'tag', 'surface'])
    assert.ok(names.includes(name), name);
  // A product is picked on the sale card, never typed: not on the panel.
  assert.ok(!names.includes('sell'));
  assert.ok(inside('end').includes('title'));
  assert.ok(!inside('end').includes('sell'));
});

test('a collection counts as selling once an item or its closing row is tied to a product', () => {
  assert.equal(sellsProduct('collection', { items: ITEMS }), false);
  assert.equal(
    detailsKind({ type: 'collection', props: { items: ITEMS } }),
    null
  );
  const linked = { items: [{ ...ITEMS[1], sell: PRODUCT }, ITEMS[0]] };
  assert.equal(sellsProduct('collection', linked), true);
  assert.equal(detailsKind({ type: 'collection', props: linked }), 'sells');
  const bundle = { items: ITEMS, end: { title: 'Get both', sell: PRODUCT } };
  assert.equal(sellsProduct('collection', bundle), true);
  // A typed price alone isn't a sale.
  assert.equal(
    sellsProduct('collection', {
      items: [{ title: 'x', price: { value: '$5' } }],
    }),
    false
  );
});

test('an agent can fill items in, but never ties one to a product', () => {
  assert.deepEqual(settingsProblems('collection', { items: ITEMS }), []);
  for (const props of [
    { items: [{ ...ITEMS[0], sell: PRODUCT }] },
    { items: ITEMS, end: { title: 'Get both', sell: PRODUCT } },
  ]) {
    const problems = settingsProblems('collection', props);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /creator’s to set/);
  }
});

test('a save keeps a product the creator picked', () => {
  const linked = { items: [{ ...ITEMS[0], sell: PRODUCT }] };
  assert.deepEqual(savedProps('collection', linked), linked);
});

test('a filled-in collection draws on the page', () => {
  const { props, missing } = readyProps('collection', {
    items: ITEMS,
    layout: 'grid',
    title: 'Shop',
  });
  assert.deepEqual(missing, []);
  const html = renderToStaticMarkup(
    createElement(Collection, props as Parameters<typeof Collection>[0])
  );
  assert.match(html, /data-block="collection"/);
  assert.match(html, /Travel presets/);
  assert.match(html, /Editing course/);
  // With no item, there's something still to fill in.
  assert.ok(readyProps('collection', {}).missing.length > 0);
});

test('a collection saved with the old layout and columns keeps its look (ui 0.20.0)', () => {
  // ui 0.20.0 replaced `layout` and `columns` with the shared layout
  // settings; a saved section is upgraded before its settings are read.
  const { props } = readyProps('collection', {
    items: ITEMS,
    layout: 'carousel',
    columns: 3,
  });
  assert.equal(props.itemLayout, 'carousel');
  assert.equal(props.perPhone, 1);
  assert.equal(props.perTablet, 3);
  assert.equal(props.perComputer, 3);
  assert.equal('layout' in props, false);
  assert.equal('columns' in props, false);
  const html = renderToStaticMarkup(
    createElement(Collection, props as Parameters<typeof Collection>[0])
  );
  assert.match(html, /data-items="carousel"/);
  // The new settings are accepted as they are.
  assert.deepEqual(
    settingsProblems('collection', {
      items: ITEMS,
      itemLayout: 'masonry',
      perPhone: 2,
      perTablet: 3,
      perComputer: 4,
    }),
    []
  );
});
