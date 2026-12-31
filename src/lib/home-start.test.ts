import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import { homeDraft, HOME_START_MAX, readHomeStart } from './home-start.ts';
import { isSampleLink, isSamplePicture } from './sample-addresses.ts';
import { websiteUrl } from './site.ts';

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

const PICTURE = 'https://levuche.com/home/pages/loaf-0.webp';

/** What the home page sends for someone who typed their own words. */
const ana = {
  v: 1,
  name: 'Ana’s Café',
  named: true,
  address: 'anas-cafe',
  look: 'night',
  blocks: [
    {
      type: 'featured-link',
      props: {
        title: 'My cake book',
        image: PICTURE,
        href: '#your-link',
        price: { value: '$35' },
      },
    },
    { type: 'creator-header', props: { name: 'Ana’s Café', avatarSize: 88 } },
  ],
  places: [
    { x: 0, y: 0, w: 6, h: 8 },
    { x: 6, y: 0, w: 4, h: 8 },
  ],
};

test('the page they made is read back as they left it', () => {
  assert.deepEqual(readHomeStart(encode(ana)), {
    name: 'Ana’s Café',
    named: true,
    address: 'anas-cafe',
    look: 'night',
    theme: {},
    blocks: ana.blocks,
    places: ana.places,
  });
});

test('anything else is not a page', () => {
  for (const value of [
    null,
    '',
    'not json',
    '%%%',
    encode([]),
    encode({ ...ana, v: 2 }),
    encode({ ...ana, name: '   ' }),
    encode({ ...ana, blocks: [] }),
    encode({ ...ana, blocks: [{ type: '<script>' }, 7, null] }),
    'A'.repeat(HOME_START_MAX + 1),
  ])
    assert.equal(readHomeStart(value), null);
});

test('how people reach them comes along, and nothing that only looks like it', () => {
  const kept = [
    'https://wa.me/919825055501',
    'tel:+442079460018',
    'https://www.instagram.com/asha.tiffin',
    'https://facebook.com/ashatiffin/',
  ];
  const dropped = [
    'https://wa.me/919825055501?text=https://bad.example',
    'https://wa.me/919825055501/../x',
    'https://wa.me.bad.example/919825055501',
    'http://wa.me/919825055501',
    'tel:123;ext=javascript:1',
    'https://www.instagram.com/a/../../l?u=bad',
    'https://l.facebook.com/l.php?u=https://bad.example',
    'https://instagram.com.bad.example/asha',
    'https://www.instagram.com/asha\nhttps://bad.example',
  ];
  const start = readHomeStart(
    encode({
      ...ana,
      blocks: [...kept, ...dropped].map((href) => ({
        type: 'action-card',
        props: { title: 'Message me', href },
      })),
      places: [],
    })
  );
  assert.deepEqual(
    start?.blocks.map(({ props }) => props.href),
    [...kept, ...dropped.map(() => undefined)]
  );
});

test('nothing in it leads anywhere: no address, no CSS, no product', () => {
  const start = readHomeStart(
    encode({
      ...ana,
      name: `  Ana\n\u0000${'x'.repeat(90)}`,
      look: 'neon',
      theme: { colors: { bg: '#fff' }, customCss: 'a{}' },
      blocks: [
        {
          type: 'link-list',
          props: {
            links: [
              { label: 'Bad', href: 'https://bad.example' },
              { label: 'Worse', href: ' javascript:alert(1)' },
              { label: 'Mail', href: 'mailto:a@bad.example' },
              { label: 'Ours', href: '#your-link', image: PICTURE },
            ],
            note: 'See https://bad.example now',
            background: { src: '//bad.example/a.png' },
            file: '/files/1',
            css: 'url(x)',
            customCss: 'x',
            sell: { item: 'a' },
          },
        },
      ],
    })
  );
  assert.ok(start);
  assert.equal(start.name.length, 60);
  assert.equal(start.look, undefined);
  assert.deepEqual(start.theme, { colors: { bg: '#fff' } });
  assert.deepEqual(start.blocks[0].props, {
    links: [
      { label: 'Bad' },
      { label: 'Worse' },
      { label: 'Mail' },
      { label: 'Ours', href: '#your-link', image: PICTURE },
    ],
    background: {},
  });
});

test('Levuche’s own pictures and samples stay, and made-up links to change', () => {
  const kept = {
    href: 'https://example.com/your-link',
    image: PICTURE,
    icon: `${websiteUrl}/home/pages/n-dog-trainer-3.webp`,
    video: 'https://levuche.com/examples/sample-video.mp4',
    song: 'https://levuche.com/examples/sample-song.mp3',
    account: 'https://instagram.com/example',
    mail: 'mailto:you@example.com',
  };
  const dropped = {
    a: 'https://levuche.com/home/pages/../../dashboard',
    b: 'https://levuche.com.bad.example/home/pages/loaf-0.webp',
    c: 'https://levuche.com/examples/other.mp4',
    d: 'https://instagram.com/somebody/else',
    e: 'https://notexample.com/your-link',
    f: 'mailto:you@bad.test',
    g: 'https://example.com/?to=https://bad.test',
    h: 'https://user@example.com:1/x',
  };
  const start = readHomeStart(
    encode({
      ...ana,
      blocks: [{ type: 'link-list', props: { ...kept, ...dropped } }],
    })
  );
  assert.deepEqual(start?.blocks[0].props, kept);
  // Publish names each of them, so none goes live by mistake.
  for (const [name, value] of Object.entries(kept))
    if (!/video|song/.test(name))
      assert.ok(isSampleLink(value) || isSamplePicture(value), value);
});

test('ordinary words keep their colons, slashes and times', () => {
  const props = { title: 'Note: open 9/5, 8:30 AM', text: 'Bread & butter' };
  const start = readHomeStart(
    encode({ ...ana, blocks: [{ type: 'text-block', props }] })
  );
  assert.deepEqual(start?.blocks[0].props, props);
});

test('the page is one page, each section checked, arranged when all are there', () => {
  const start = readHomeStart(encode(ana))!;
  const whole = homeDraft(start, { look: 'night' }, (_, props) => props);
  assert.equal(whole.pages.length, 1);
  assert.deepEqual(
    whole.pages[0].blocks.map((block) => block.type),
    ['featured-link', 'creator-header']
  );
  assert.deepEqual(whole.pages[0].layouts.desktop, [
    { i: 'home-0', x: 0, y: 0, w: 6, h: 8 },
    { i: 'home-1', x: 6, y: 0, w: 4, h: 8 },
  ]);
  // One the editor wouldn't save is left out, and the app arranges the rest.
  const part = homeDraft(start, {}, (type, props) =>
    type === 'featured-link' ? null : props
  );
  assert.deepEqual(
    part.pages[0].blocks.map((block) => block.type),
    ['creator-header']
  );
  assert.deepEqual(part.pages[0].layouts, {});
});

test('an arrangement off the page is not used', () => {
  for (const place of [
    { x: 6, y: 0, w: 6, h: 1 },
    { x: 0, y: 0, w: 0, h: 1 },
    { x: 0.5, y: 0, w: 1, h: 1 },
    null,
  ])
    assert.deepEqual(
      readHomeStart(encode({ ...ana, places: [place, ana.places[1]] }))?.places,
      []
    );
});

test('the typefaces they saw come with the page', async () => {
  const { readDesign } = await import('./design.ts');
  // Every one the home page sends (its hand-off.ts), and one of a device's.
  for (const font of [
    'g:fraunces',
    'g:anton',
    'g:outfit',
    'g:syne',
    'g:instrument-serif',
    'g:space-grotesk',
    'g:dm-serif-display',
    'g:dm-sans',
    "'Iowan Old Style', Georgia, serif",
  ]) {
    const theme = { font: 'g:dm-sans', headingFont: font };
    const start = readHomeStart(encode({ ...ana, look: undefined, theme }));
    assert.deepEqual(readDesign(start?.theme), theme, font);
  }
});
