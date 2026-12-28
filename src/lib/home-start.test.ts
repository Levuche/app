import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  homeBlocks,
  homeDraft,
  homeLayouts,
  HOME_START_MAX,
  readHomeStart,
} from './home-start.ts';

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** What the home page sends for a baker who typed their own words. */
const ana = {
  v: 1,
  name: 'Ana’s Café',
  named: true,
  address: 'anas-cafe',
  tagline: 'Cakes for birthdays.',
  look: 'night',
  sections: [
    { id: 'product', title: 'My cake book', text: '12 cakes.', price: '$35' },
    { id: 'profile' },
    { id: 'tips', title: 'Leave a tip', text: 'If something here helped.' },
    { id: 'faq', items: [{ title: 'Do you ship?', text: 'No, sorry.' }] },
    { id: 'links', items: [{ title: 'Order', text: 'By Thursday' }] },
  ],
};

/** An example page's sections, as example-baker has them. */
const example = [
  {
    id: 'a',
    type: 'creator-header',
    props: { name: 'Rise & Crumb', tagline: 'Slow bread.', avatar: '/files/1' },
  },
  {
    id: 'b',
    type: 'featured-link',
    props: {
      title: 'Sourdough, week one',
      detail: 'A guide.',
      image: '/files/2',
      price: { value: '$20', note: 'once' },
      href: '#your-link',
    },
  },
  {
    id: 'c',
    type: 'link-list',
    props: { links: [{ label: 'Saturday loaf list', href: '#your-link' }] },
  },
  {
    id: 'd',
    type: 'newsletter-band',
    props: {
      title: 'Bread letters',
      surface: { color: '#33101F' },
      tag: { text: 'Example' },
    },
  },
  {
    id: 'e',
    type: 'text-block',
    props: { overlay: 'your-link', text: 'Put in your link.' },
  },
];

test('the page they made is read back as they left it', () => {
  const start = readHomeStart(encode(ana));
  assert.ok(start);
  assert.equal(start.name, 'Ana’s Café');
  assert.equal(start.named, true);
  assert.equal(start.address, 'anas-cafe');
  assert.equal(start.look, 'night');
  assert.deepEqual(
    start.sections.map((one) => one.id),
    ['product', 'profile', 'tips', 'faq', 'links']
  );
});

test('anything else is not a page: the usual copy is made', () => {
  for (const value of [
    null,
    '',
    'not json',
    '%%%',
    encode([]),
    encode({ ...ana, v: 2 }),
    encode({ ...ana, name: '   ' }),
    encode({ ...ana, sections: [{ id: 'custom-html' }] }),
    'A'.repeat(HOME_START_MAX + 1),
  ])
    assert.equal(readHomeStart(value), null);
});

test('only known sections and looks, once each, in plain words of a set length', () => {
  const start = readHomeStart(
    encode({
      ...ana,
      name: `  Ana\n\u0000${'x'.repeat(90)}`,
      look: 'neon',
      sections: [
        { id: 'product', title: 'One', href: 'https://bad.example' },
        { id: 'product', title: 'Two' },
        { id: 'toString' },
        { id: 'links', items: [{ title: 'A' }, { text: 'no title' }, 7] },
      ],
    })
  );
  assert.ok(start);
  assert.equal(start.name.length, 60);
  assert.match(start.name, /^Ana x+$/);
  assert.equal(start.look, undefined);
  assert.deepEqual(start.sections, [
    { id: 'product', title: 'One' },
    { id: 'links', items: [{ title: 'A', text: '' }] },
  ]);
});

test('their words, order and sections go over the example’s pictures and links', () => {
  const start = readHomeStart(encode(ana))!;
  const blocks = homeBlocks(start, example, { tips: true });
  assert.deepEqual(
    blocks.map((one) => one.type),
    [
      'featured-link',
      'creator-header',
      'tip-jar',
      'faq-list',
      'link-list',
      'text-block',
    ]
  );
  const [product, profile, , faq, links] = blocks;
  assert.deepEqual(product.props, {
    title: 'My cake book',
    detail: '12 cakes.',
    image: '/files/2',
    price: { value: '$35', note: 'once' },
    href: '#your-link',
  });
  assert.deepEqual(profile.props, {
    name: 'Ana’s Café',
    tagline: 'Cakes for birthdays.',
    avatar: '/files/1',
  });
  assert.deepEqual(faq.props, {
    items: [{ question: 'Do you ship?', answer: 'No, sorry.' }],
  });
  // The example's own links stay, for them to change.
  assert.deepEqual(links.props, example[2].props);
  // Where nothing can be sold, no tip jar.
  assert.ok(!homeBlocks(start, example).some((one) => one.type === 'tip-jar'));
});

test('the example’s own label goes, and its section colour with another look', () => {
  const form = { ...ana, sections: [{ id: 'form' }] };
  const night = homeBlocks(readHomeStart(encode(form))!, example);
  assert.deepEqual(night[0].props, { title: 'Bread letters' });
  const own = homeBlocks(
    readHomeStart(encode({ ...form, look: 'own' }))!,
    example
  );
  assert.deepEqual(own[0].props, {
    title: 'Bread letters',
    surface: { color: '#33101F' },
  });
});

test('with no example, the words come from the home page and every button says what to do', () => {
  const start = readHomeStart(encode(ana))!;
  const blocks = homeBlocks(start, []);
  const product = blocks.find((one) => one.type === 'featured-link')!;
  assert.equal((product.props as { href: string }).href, '#your-link');
  const last = blocks.at(-1)!;
  assert.equal(last.type, 'text-block');
  assert.equal((last.props as { overlay: string }).overlay, 'your-link');
});

test('every row is full and nothing overlaps, for any number of sections', () => {
  const ids = [
    'profile',
    'product',
    'links',
    'video',
    'gallery',
    'booking',
    'form',
    'map',
    'faq',
  ];
  for (let count = 1; count <= ids.length; count++)
    for (const list of [ids, [...ids].reverse()]) {
      const start = readHomeStart(
        encode({
          ...ana,
          sections: list.slice(0, count).map((id) => ({
            id,
            items: [{ title: 'A', text: 'B' }],
          })),
        })
      )!;
      const blocks = homeBlocks(start, []);
      const layouts = homeLayouts(blocks);
      for (const places of [layouts.desktop, layouts.tablet]) {
        assert.equal(places.length, blocks.length);
        const taken = new Set<string>();
        for (const { x, y, w, h } of places) {
          assert.ok(x >= 0 && x + w <= 10);
          for (let i = x; i < x + w; i++)
            for (let j = y; j < y + h; j++) {
              assert.ok(!taken.has(`${i}:${j}`), 'two sections overlap');
              taken.add(`${i}:${j}`);
            }
        }
        // No empty row between two sections.
        const bottom = Math.max(...places.map(({ y, h }) => y + h));
        for (let row = 0; row < bottom; row++)
          assert.ok([...taken].some((cell) => cell.endsWith(`:${row}`)));
      }
    }
});

test('the copy is one page, in the look given', () => {
  const draft = homeDraft(
    readHomeStart(encode(ana))!,
    { blocks: example, theme: { look: 'night' } },
    { tips: true }
  );
  assert.equal(draft.pages.length, 1);
  assert.equal(draft.pages[0].path, '');
  assert.deepEqual(draft.theme, { look: 'night' });
});
