import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type MenuPage, pageFact, siteMenu, untitled } from './site-menu.ts';

const page = (
  path: string,
  title: string,
  blocks: MenuPage['blocks'] = [],
  hidden = false
): MenuPage => ({ path, title, blocks, hidden });

const home = page('', 'Home', [
  {
    type: 'creator-header',
    props: { name: 'Rise & Crumb', avatar: 'https://example.com/a.jpg' },
  },
]);
const where = {
  base: 'https://levuche.page/rise',
  handle: 'rise',
};

test('a site with only Home to show has no menu', () => {
  assert.equal(siteMenu([home], { ...where, at: '' }), null);
  assert.equal(
    siteMenu([home, page('shop', 'Shop', [], true)], { ...where, at: '' }),
    null
  );
});

test('a page’s address can be made another way, as a showcase’s frame does', () => {
  const menu = siteMenu([home, page('shop', 'Shop')], {
    ...where,
    at: '',
    href: (path) => `?frame=1${path && `&page=${path}`}`,
  });
  assert.equal(menu?.home.href, '?frame=1');
  assert.equal(menu?.pages[0].href, '?frame=1&page=shop');
});

test('the menu lists every page that isn’t hidden, and marks the open one', () => {
  const pages = [
    home,
    page('shop', 'Shop'),
    page('secret', 'Secret', [], true),
    page('about', 'About'),
  ];
  const menu = siteMenu(pages, { ...where, at: 'about' });
  assert.ok(menu);
  assert.equal(menu.name, 'Rise & Crumb');
  assert.equal(menu.photo, 'https://example.com/a.jpg');
  assert.deepEqual(
    [menu.home, ...menu.pages].map((one) => [one.title, one.href, one.current]),
    [
      ['Home', 'https://levuche.page/rise/', false],
      ['Shop', 'https://levuche.page/rise/shop', false],
      ['About', 'https://levuche.page/rise/about', true],
    ]
  );
  // A hidden page and a policy have the menu too, with nothing marked.
  for (const at of ['secret', 'privacy']) {
    const same = siteMenu(pages, { ...where, at });
    assert.ok(same);
    assert.equal(
      [same.home, ...same.pages].some((one) => one.current),
      false
    );
  }
  // Another page as Home: the name stays, from the page with the profile.
  const swapped = siteMenu([page('', 'Shop'), { ...home, path: 'home-page' }], {
    ...where,
    at: '',
  });
  assert.equal(swapped?.name, 'Rise & Crumb');
  // With no name on the profile, the address says whose it is.
  const plain = siteMenu([page('', 'Home'), pages[1]], { ...where, at: '' });
  assert.equal(plain?.name, 'rise');
});

test('a page’s fact is its next date, else what it offers, else nothing', () => {
  const now = new Date('2026-12-24T00:00:00Z');
  const offers = [
    { type: 'collection', props: { items: [{}, {}, {}] } },
    { type: 'pack-row', props: {} },
    { type: 'text-block', props: {} },
  ];
  assert.equal(pageFact(page('a', 'A', offers), now), 4);
  assert.equal(pageFact(page('a', 'A', [offers[1]]), now), 1);
  assert.equal(pageFact(page('a', 'A', [offers[2]]), now), null);
  const events = {
    type: 'event-list',
    props: {
      data: [
        { date: 'Sat 16 Jan', dateTime: '2027-01-16T10:00:00Z' },
        { date: 'Sat 9 Jan', dateTime: '2027-01-09T10:00:00Z' },
        { date: 'Sat 5 Dec', dateTime: '2026-12-05T10:00:00Z' },
        { date: 'Soon' },
      ],
    },
  };
  assert.equal(pageFact(page('a', 'A', [...offers, events]), now), 'Sat 9 Jan');
  // Settings saved wrong never break the page.
  assert.equal(
    pageFact(
      page('a', 'A', [
        { type: 'event-list', props: { data: 'x' } },
        { type: 'collection', props: { items: null } },
      ]),
      now
    ),
    null
  );
});

test('a page beside Home with no profile is named by its own title', () => {
  assert.equal(untitled(page('shop', 'Shop')), 'Shop');
  assert.equal(untitled(page('about', 'About', home.blocks)), null);
  assert.equal(untitled(page('', 'Home')), null);
});

test('a page inside another comes right after it, one step in', () => {
  const menu = siteMenu(
    [
      home,
      page('shop/cakes', 'Cakes'),
      page('about', 'About'),
      page('shop', 'Shop'),
      page('shop/cakes/wedding', 'Wedding'),
      page('hidden', 'Hidden', [], true),
      page('hidden/inside', 'Inside'),
    ],
    { ...where, at: 'shop/cakes' }
  );
  assert.deepEqual(
    menu?.pages.map((one) => [one.title, one.depth]),
    [
      ['About', 0],
      ['Shop', 0],
      ['Cakes', 1],
      ['Wedding', 2],
      ['Inside', 0],
    ]
  );
  assert.equal(menu?.pages.find((one) => one.current)?.title, 'Cakes');
});
