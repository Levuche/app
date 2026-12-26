// Links between a site's own pages (#22). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import type { SiteSnapshot } from './db.ts';

const {
  brokenPageLinks,
  goneWords,
  offersPages,
  opensHere,
  ownHref,
  ownPath,
  withOwnBase,
} = await import('./own-links.ts');
const { cleanLink } = await import('./clean-link.ts');
const { contactLink, fullLink } = await import('./full-link.ts');

const AT = ['maya.levuche.page', 'maya.example'];

test('a link to one of the site’s own pages is known by its path or whole address', () => {
  for (const [href, path] of [
    ['/', ''],
    ['/shop', 'shop'],
    ['/Shop/Cakes/', 'shop/cakes'],
    ['/shop?x=1#prices', 'shop'],
    ['https://maya.levuche.page', ''],
    ['https://maya.levuche.page/shop', 'shop'],
    ['http://MAYA.example/shop/cakes?a=b', 'shop/cakes'],
  ] as const)
    assert.equal(ownPath(href, AT), path, href);
  for (const href of [
    '',
    '#prices',
    '//evil.test/shop',
    '/\\evil.test',
    'mailto:maya@maya.example',
    'https://other.levuche.page/shop',
    'https://maya.example.test/shop',
    'https://instagram.com/maya',
  ])
    assert.equal(ownPath(href, AT), null, href);
  // On the dev host a site is under its handle, and only its own counts.
  const dev = ['sites-dev.levuche.com/maya'];
  assert.equal(ownPath('https://sites-dev.levuche.com/maya/shop', dev), 'shop');
  assert.equal(ownPath('https://sites-dev.levuche.com/mayas/shop', dev), null);
  assert.equal(ownPath('/%E0%A4%A', AT), '%e0%a4%a');
});

test('a picked page stays a path when its box is left', () => {
  for (const link of ['/', '/shop', '/shop/cakes'])
    assert.equal(cleanLink(fullLink(contactLink(link))), link);
});

test('pages are offered for links visitors follow, not for profiles or players', () => {
  assert.equal(offersPages('link-list', 'href'), true);
  assert.equal(offersPages('form-section', 'next'), true);
  assert.equal(offersPages(undefined, 'href'), true);
  for (const [type, setting] of [
    ['social-icons', 'href'],
    ['app-badges', 'href'],
    ['spotify-embed', 'url'],
    ['link-card', 'video'],
  ] as const)
    assert.equal(offersPages(type, setting), false, `${type} ${setting}`);
});

test('Levuche’s own addresses and files on a site are never called missing', () => {
  const known = new Set(['shop', 'refunds']);
  for (const path of ['', 'shop', 'refunds', 'order', 'files/x', 'robots.txt'])
    assert.equal(opensHere(path, known), true, path);
  for (const path of ['classes', 'shop/cakes'])
    assert.equal(opensHere(path, known), false, path);
});

const draft = (
  pages: { path: string; blocks: [string, Record<string, unknown>][] }[],
  legal: unknown = {}
) =>
  ({
    theme: {},
    legal,
    pages: pages.map(({ path, blocks }) => ({
      id: `p-${path}`,
      path,
      title: path || 'Home',
      frame: 'beside',
      hidden: false,
      layouts: {},
      blocks: blocks.map(([type, props], at) => ({
        id: `${path}-${at}`,
        type,
        props,
      })),
    })),
  }) as unknown as SiteSnapshot;

test('Publish lists each section that links to a page that isn’t there', () => {
  const site = { known: ['shop'], addresses: AT };
  const broken = brokenPageLinks(
    draft(
      [
        {
          path: '',
          blocks: [
            ['link-card', { title: 'Shop', href: '/shop' }],
            [
              'link-list',
              {
                links: [
                  { label: 'Classes', href: '/classes' },
                  { label: 'Same', href: 'https://maya.example/classes' },
                  { label: 'Out', href: 'https://example.net/classes' },
                ],
              },
            ],
            [
              'text-block',
              { text: 'See [the guide](/guide) or [shop](/shop)' },
            ],
          ],
        },
        { path: 'shop', blocks: [['form-section', { next: '/thanks' }]] },
      ],
      { footer: { menu: [{ label: 'Old', href: '/old' }] } }
    ),
    site
  );
  assert.deepEqual(
    broken.map(({ blockId, page, what }) => [blockId, page?.title, what]),
    [
      ['-1', 'Home', [goneWords('classes')]],
      ['-2', 'Home', [goneWords('guide')]],
      ['shop-0', 'shop', [goneWords('thanks')]],
      [null, undefined, [goneWords('old')]],
    ]
  );
  // Nothing to say when every page is there, and no page named on one.
  const one = draft([{ path: '', blocks: [['link-card', { href: '/gone' }]] }]);
  assert.equal(brokenPageLinks(one, site)[0].page, undefined);
  assert.deepEqual(
    brokenPageLinks(one, { known: ['gone'], addresses: AT }),
    []
  );
});

test('a page’s link starts at the site’s own place where it sits under a path', () => {
  const blocks = [
    {
      type: 'link-list',
      props: {
        links: [
          { label: 'Shop', href: '/shop' },
          { label: 'Home', href: '/' },
          { label: 'Out', href: 'https://example.net/shop' },
        ],
        title: '/shop',
      },
    },
    {
      type: 'text-block',
      props: { text: 'See [the shop](/shop), a/b or [out](https://x.test/a).' },
    },
    {
      type: 'text-block',
      props: {
        text: '{"type":"link","href":"/shop","children":[]}',
      },
    },
  ];
  const [list, words, doc] = withOwnBase(blocks, 'https://dev.test/maya');
  assert.deepEqual(
    (list.props.links as { href: string }[]).map((link) => link.href),
    ['/maya/shop', '/maya', 'https://example.net/shop']
  );
  assert.equal(list.props.title, '/shop');
  assert.equal(
    words.props.text,
    'See [the shop](/maya/shop), a/b or [out](https://x.test/a).'
  );
  assert.match(String(doc.props.text), /"href":"\/maya\/shop"/);
  // On a host of its own nothing changes.
  assert.equal(withOwnBase(blocks, 'https://maya.levuche.page'), blocks);
  assert.equal(ownHref('/thanks', 'https://dev.test/maya'), '/maya/thanks');
  assert.equal(ownHref('https://a.test/', '/view/ws/draft'), 'https://a.test/');
});
