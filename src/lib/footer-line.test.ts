// The line above a site's footer (#784). SiteFooter draws the footer on the
// live page and in every preview as CreatorFooter with footerProps, so
// drawing that proves both. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { CreatorFooter } = await import('@levuche/ui');
const { footerProps, readFooter } = await import('./footer.ts');

const draw = (legal: unknown) =>
  renderToStaticMarkup(
    createElement(CreatorFooter, {
      ...footerProps(readFooter(legal)),
      links: [],
    })
  );

test('a footer saved before the switch keeps its line above (#784)', () => {
  for (const legal of [null, { footer: { credits: 'Photos by Ana' } }]) {
    const html = draw(legal);
    assert.match(html, /border-t/);
    assert.doesNotMatch(html, /data-footer-divider/);
  }
});

test('turning the line above off takes it away (#784)', () => {
  const html = draw({ footer: { credits: 'Photos by Ana', divider: false } });
  assert.match(html, /data-footer-divider="off"/);
  assert.doesNotMatch(html, /border-t/);
  assert.match(html, /Photos by Ana/);
});
