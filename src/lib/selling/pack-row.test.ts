// Product in a list (#1192) is drawn as its own compact row, ui's PackRow,
// not as a second Featured product: on sale with a plain link to its buy
// page, in the editor with a button that does nothing, and never with the
// product's ids on the page. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../test/load-ui.ts';

const { PackRow, FeaturedPack } = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { packRowProps, ROW_SELLS } = await import('./pack-row.ts');
const { PRODUCT_PRICE_SHOWN } = await import('./products.ts');

const SAVED = {
  title: 'Lightroom presets',
  detail: '12 presets for golden hour',
  buttonLabel: 'Get them',
};

const drawn = (props: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(PackRow as never, props));

const links = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => m[1]);

test('on sale, the row links to its buy page with its own words', () => {
  const html = drawn(
    packRowProps(
      { ...SAVED, [PRODUCT_PRICE_SHOWN]: '$9' },
      { price: '$12', buyHref: '/buy/b1' },
      'Not on sale yet'
    )
  );
  assert.match(html, /data-block="pack-row"/);
  assert.deepEqual(links(html), ['/buy/b1']);
  assert.match(html, /Get them/);
  // The confirmed price, not the editor's.
  assert.match(html, /\$12/);
  assert.doesNotMatch(html, /\$9/);
});

test('in the editor, the price is the product’s and the button does nothing', () => {
  const picked = drawn(
    packRowProps(
      { ...SAVED, [PRODUCT_PRICE_SHOWN]: '$9' },
      null,
      'Not on sale yet'
    )
  );
  assert.match(picked, /data-block="pack-row"/);
  assert.deepEqual(links(picked), []);
  assert.match(picked, /data-part="button"[^>]*>.*Get them/);
  assert.match(picked, /\$9/);

  const none = drawn(packRowProps(SAVED, null, 'Not on sale yet'));
  assert.match(none, /Not on sale yet/);
});

test('a blank button label falls back to the row’s own words', () => {
  const html = drawn(
    packRowProps(
      { ...SAVED, buttonLabel: '  ' },
      { price: '$12', buyHref: '/buy/b1' },
      'Not on sale yet'
    )
  );
  assert.match(html, />Buy</);
});

test('the stand-in product never reaches the page', () => {
  for (const sale of [{ price: '$12', buyHref: '/buy/b1' }, null]) {
    const html = drawn(packRowProps(SAVED, sale, 'Not on sale yet'));
    assert.doesNotMatch(
      html,
      new RegExp(`="${ROW_SELLS.itemId}"|itemId|variantId|priceId`)
    );
    assert.doesNotMatch(html, /name="sell"/);
  }
});

test('the row is not the featured card', () => {
  const row = drawn(packRowProps(SAVED, null, 'Not on sale yet'));
  const card = renderToStaticMarkup(
    createElement(FeaturedPack as never, { ...SAVED, price: '$9' })
  );
  assert.doesNotMatch(row, /data-block="featured-pack"/);
  assert.match(card, /data-block="featured-pack"/);
});
