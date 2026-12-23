// A ping on each link pressed on a live page (#457): which links get one,
// their keys, and the table of what each key is. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addPings, isLinkKey, linkTarget, pingTarget } from './pings.ts';

const BASE = 'https://maya.levuche.page';
const types = { b_7Kq2: 'link-list', social: 'social-links', faq: 'faq' };
const footer = `<div data-page-footer=""><footer><a href="${BASE}/privacy">Privacy policy</a><a href="https://shop.example/returns">Returns</a><span><a href="https://levuche.com/?utm_source=levuche_page&amp;utm_medium=creator_page&amp;utm_campaign=made_with&amp;utm_content=maya">Made with Levuche</a><a href="https://levuche.com/privacy?utm_source=levuche_page&amp;utm_medium=creator_page&amp;utm_campaign=privacy&amp;utm_content=maya">Privacy</a><a rel="nofollow" href="https://app.levuche.com/report/maya?utm_source=levuche_page&amp;utm_medium=creator_page&amp;utm_campaign=report&amp;utm_content=maya">Report this page</a></span></footer></div>`;

const column = `<!DOCTYPE html><html><head><title>Maya &lt;3</title><style>a[href]>b{color:red}</style></head><body><div data-in-app-bar=""><a href="intent://x">Open in browser</a></div><main data-frame="column"><div data-page-block="b_7Kq2" class="flex"><a href="https://shop.example/hat?utm_source=levuche" class="btn"><span>Shop <b>my</b> hats</span></a><a href="https://shop.example/hat">Hat again</a><a href="#faq">Jump</a><img src="x.png" alt=""/><a href="mailto:maya@example.com">Email me</a></div><div data-page-block="social"><a aria-label="Maya on Instagram" href="https://instagram.com/maya" target="_blank" rel="noopener"><svg aria-hidden="true"><path d="M0 0"></path></svg></a><a href="tel:+15551234567">Call</a></div><div data-page-block="faq"><details><summary>Q</summary><p>A, see <a href="/shop">the shop</a>.</p></details></div></main>${footer}</body></html>`;

const beside = column
  .replace('<main data-frame="column">', '<main><div data-site-grid="">')
  .replace('</main>', '</div></main>')
  .replaceAll('data-page-block=', 'data-grid-block=');

const pingsOf = (html: string) =>
  [...html.matchAll(/<a [^>]*?ping="([^"]*)"/g)].map((m) => m[1]);

test('each link in a section gets a ping keyed by its block and its place', () => {
  const { html, links } = addPings(column, {
    version: 7,
    base: BASE,
    blockTypes: types,
  });
  assert.deepEqual(pingsOf(html), [
    '/_c/7/b_7Kq2.0',
    '/_c/7/b_7Kq2.1',
    '/_c/7/b_7Kq2.2',
    '/_c/7/social.0',
    '/_c/7/social.1',
    '/_c/7/faq.0',
    '/_c/7/footer.policy.privacy',
    '/_c/7/footer.link.0',
    '/_c/7/footer.made_with',
    '/_c/7/footer.privacy',
    '/_c/7/footer.report',
  ]);
  // The jump, the open-in-browser bar and the style aren't touched.
  assert.match(html, /<a href="#faq">Jump<\/a>/);
  assert.match(html, /<a href="intent:\/\/x">Open in browser<\/a>/);
  assert.match(html, /<style>a\[href\]>b\{color:red\}<\/style>/);
  // Everything else is as it was.
  assert.equal(html.replace(/ ping="[^"]*"/g, ''), column);

  assert.deepEqual(links['b_7Kq2.0'], {
    blockType: 'link-list',
    targetHost: 'shop.example',
    targetPath: '/hat',
    label: 'Shop my hats',
  });
  // The same address twice is two keys.
  assert.equal(links['b_7Kq2.1'].targetPath, '/hat');
  assert.equal(links['b_7Kq2.1'].label, 'Hat again');
  // A mail or phone link keeps only its kind, never the address.
  assert.deepEqual(links['b_7Kq2.2'], {
    blockType: 'link-list',
    targetHost: 'mailto',
    targetPath: '',
    label: 'Email me',
  });
  assert.equal(links['social.1'].targetHost, 'tel');
  // A link with only an icon is named by its aria-label.
  assert.equal(links['social.0'].label, 'Maya on Instagram');
  // A link to the site's own page.
  assert.deepEqual(links['faq.0'], {
    blockType: 'faq',
    targetHost: 'maya.levuche.page',
    targetPath: '/shop',
    label: 'the shop',
  });
  assert.equal(links['footer.made_with'].blockType, 'footer');
  assert.equal(links['footer.link.0'].targetHost, 'shop.example');
  assert.ok(!JSON.stringify(links).includes('maya@example.com'));
  assert.ok(!JSON.stringify(links).includes('5551234567'));
});

test('the menu between pages has keys of its own, apart from the footer’s', () => {
  const { html, links } = addPings(
    '<header data-page-menu=""><a href="https://maya.levuche.page/">Maya</a><nav><a href="https://maya.levuche.page/shop">Shop</a></nav></header><div data-page-footer=""><a href="https://maya.levuche.page/privacy">Privacy</a></div>',
    { version: 3, base: 'https://maya.levuche.page', blockTypes: {} }
  );
  assert.match(html, /ping="\/_c\/3\/menu\.1">Shop/);
  assert.deepEqual(
    Object.entries(links).map(([key, one]) => [
      key,
      one.blockType,
      one.targetPath,
    ]),
    [
      ['menu.0', 'menu', '/'],
      ['menu.1', 'menu', '/shop'],
      ['footer.policy.privacy', 'footer', '/privacy'],
    ]
  );
});

test('the column and beside frames give the same keys for the same blocks', () => {
  const a = addPings(column, { version: 3, base: BASE, blockTypes: types });
  const b = addPings(beside, { version: 3, base: BASE, blockTypes: types });
  assert.deepEqual(pingsOf(a.html), pingsOf(b.html));
  assert.deepEqual(a.links, b.links);
});

test('with pings off the page is left alone, and the table is the same', () => {
  const on = addPings(column, { version: 3, base: BASE, blockTypes: types });
  const off = addPings(column, {
    version: 3,
    base: BASE,
    blockTypes: types,
    pings: false,
  });
  assert.equal(off.html, column);
  assert.deepEqual(off.links, on.links);
});

test('on the dev host the ping stays under the page’s own path', () => {
  const { html } = addPings(
    '<div data-page-block="a"><a href="https://x.example/">X</a></div>',
    {
      version: 2,
      base: 'https://sites-dev.levuche.com/maya',
      blockTypes: { a: 'link' },
    }
  );
  assert.deepEqual(pingsOf(html), ['/maya/_c/2/a.0']);
});

test('a link that already has a ping, or a block id that isn’t a safe key, is left alone', () => {
  const { html, links } = addPings(
    '<div data-page-block="a b"><a href="https://x.example/">X</a></div><div data-page-block="ok"><a href="https://y.example/" ping="/elsewhere">Y</a></div>',
    { version: 1, base: BASE, blockTypes: {} }
  );
  assert.deepEqual(pingsOf(html), ['/elsewhere']);
  assert.deepEqual(Object.keys(links), ['ok.0']);
});

test('a label is the link’s words, decoded, one line, at most 100 characters', () => {
  const long = 'Word '.repeat(40);
  const { links } = addPings(
    `<div data-page-block="a"><a href="https://x.example/">Tom &amp; Jerry&#x27;s\n  shop</a><a href="https://x.example/2">${long}</a></div>`,
    { version: 1, base: BASE, blockTypes: { a: 'link' } }
  );
  assert.equal(links['a.0'].label, "Tom & Jerry's shop");
  assert.equal(links['a.1'].label.length, 100);
});

test('a block id with uuid-style dashes is a key', () => {
  assert.ok(isLinkKey('3f2504e0-4f89-11d3-9a0c-0305e82c3301.4'));
  assert.ok(isLinkKey('footer.policy.privacy'));
  assert.ok(!isLinkKey('footer'));
  assert.ok(!isLinkKey('a/b.1'));
  assert.ok(!isLinkKey('a.b.c.d'));
});

test('a ping’s address is read back strictly', () => {
  assert.deepEqual(pingTarget('_c/7/b_7Kq2.1'), {
    version: 7,
    key: 'b_7Kq2.1',
  });
  assert.equal(pingTarget('_c/x/b.1'), null);
  assert.equal(pingTarget('_c/7/b.1/more'), null);
  assert.equal(pingTarget('_c/7/<script>'), null);
  assert.deepEqual(linkTarget('/shop?x=1', BASE), {
    targetHost: 'maya.levuche.page',
    targetPath: '/shop',
  });
});
