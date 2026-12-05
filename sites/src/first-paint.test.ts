// A creator page draws at once (#3): its fonts are the device's own, its
// styles are inline, and the browser connects early to where its pictures
// are. And a section that sells draws as a plain link to its buy page,
// with nothing on the page about what it sells (#188). Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../../src/test/load-ui.ts';
import { pictureOrigins } from './visitor.ts';

const { createElement, Fragment } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { readyProps } = await import('../../src/lib/blocks.ts');
const { liveFeaturedProduct } =
  await import('../../src/lib/selling/featured-product.ts');
const { withLivePrices } = await import('../../src/lib/selling/live-price.ts');

const APP = 'https://app.levuche.com';
const OWN = 'https://sam.levuche.page';

test('the origins of a page’s pictures, as React writes them, without its own', () => {
  const html = [
    `<div data-site style="--page-picture:url(&quot;${APP}/backgrounds/dusk.webp&quot;)">`,
    `<img src="${OWN}/favicon.svg"/>`,
    `<img src="${APP}/files/a.webp" srcSet="https://cdn.example.com/a.webp 2x"/>`,
    `<a href="https://youtube.com/@sam">Videos</a>`,
    `<a href="${APP}/report?site=sam">Report</a>`,
    '</div>',
  ].join('');
  assert.deepEqual(pictureOrigins(html, OWN), [APP, 'https://cdn.example.com']);
  assert.deepEqual(pictureOrigins(html, OWN, 1), [APP]);
});

test('plain links, other schemes and the page’s own pictures connect nowhere', () => {
  for (const html of [
    `<a href="${APP}/report">Report</a>`,
    `<img src="${OWN}/files/me.webp"/>`,
    `<img src="data:image/png;base64,AAAA"/>`,
    `<div style="--page-picture:url(&quot;/backgrounds/dusk.webp&quot;)"></div>`,
    `<img src="http://insecure.example/a.png"/>`,
    // Words on the page have their quotes escaped, so they aren't a src.
    '<p>see src=&quot;https://words.example in a sentence</p>',
  ])
    assert.deepEqual(pictureOrigins(html, OWN), [], html);
});

test('no font files or imported styles hold up the first paint', () => {
  const sheets = [
    new URL('./site.css', import.meta.url),
    new URL('../../node_modules/@levuche/ui/src/tokens.css', import.meta.url),
  ];
  for (const sheet of sheets) {
    const css = readFileSync(sheet, 'utf8');
    assert.doesNotMatch(css, /@font-face/i, sheet.pathname);
    assert.doesNotMatch(css, /@import\s+url\(/i, sheet.pathname);
    assert.doesNotMatch(css, /\.(woff2?|ttf|otf)\b/i, sheet.pathname);
  }
});

/** Made up: no real product, price or id. */
const SELL = {
  itemId: 'madeupitem000000000000001',
  variantId: 'madeupvariant',
  priceId: 'madeupprice',
};

test('a Featured product goes live as a link to /buy/<section>, with no data-sell', () => {
  const blocks = [
    {
      id: 'b-on-sale',
      type: 'featured-pack',
      props: { title: 'Made-up guide', sell: SELL },
    },
    // Picked but never put on sale: no price goes out with it.
    {
      id: 'b-waiting',
      type: 'featured-pack',
      props: { title: 'Another', sell: SELL, price: 'typed in' },
    },
  ];
  const snapshot = withLivePrices(
    {
      theme: {},
      pages: [
        {
          id: 'p',
          path: '',
          title: 'Home',
          frame: 'beside',
          hidden: false,
          blocks,
          layouts: {},
        },
      ],
    } as unknown as Parameters<typeof withLivePrices>[0],
    { 'b-on-sale': '[PRICE]' }
  );
  const [onSale, waiting] = snapshot.pages[0].blocks;
  assert.equal((onSale.props as { price?: string }).price, '[PRICE]');
  assert.equal('price' in (waiting.props as object), false);

  const draw = (block: { id: string; type: string; props: unknown }) =>
    liveFeaturedProduct(
      block.id,
      block.props,
      readyProps(block.type, block.props).props
    );
  assert.equal(draw(waiting), null);
  const html = renderToStaticMarkup(
    createElement(Fragment, null, draw(onSale))
  );
  assert.match(html, /href="\/buy\/b-on-sale"/);
  assert.match(html, /\[PRICE\]/);
  assert.match(html, /Made-up guide/);
  assert.doesNotMatch(html, /data-sell/);
  for (const id of Object.values(SELL)) assert.equal(html.includes(id), false);
});
