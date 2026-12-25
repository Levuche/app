// What an applied example leaves behind, listed on Publish (#583). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import type { SiteSnapshot } from './db.ts';

const {
  exampleLeftovers,
  isSampleLink,
  isSamplePicture,
  sampleContent,
  SAMPLE_LINK,
  SAMPLE_PICTURE,
} = await import('./example-leftovers.ts');
const { appUrl } = await import('./site.ts');

test('made-up example addresses are found', () => {
  for (const href of [
    'https://example.com',
    'https://example.com/join',
    'http://shop.example.org/book',
    'https://example.net/',
    'mailto:hello@example.com',
    'https://www.instagram.com/example',
    'https://www.youtube.com/@example',
    'https://www.tiktok.com/@example/',
    'https://www.twitch.tv/example',
    'https://soundcloud.com/example',
  ])
    assert.equal(isSampleLink(href), true, href);
});

test("a creator's own addresses are left alone", () => {
  for (const href of [
    'https://example.company/x',
    'https://notexample.com',
    'https://mysite.com/example',
    'https://www.instagram.com/examples',
    'https://www.instagram.com/maya/example',
    'mailto:maya@gmail.com',
    'https://levuche.com',
    '/example',
    'not a link',
  ])
    assert.equal(isSampleLink(href), false, href);
});

test('sample pictures come from the examples, not the app', () => {
  assert.equal(isSamplePicture('https://levuche.com/examples/maya.jpg'), true);
  assert.equal(isSamplePicture('/examples/maya.jpg'), true);
  assert.equal(isSamplePicture(`${appUrl}/files/maya`), false);
  assert.equal(isSamplePicture('https://levuche.com/blog/examples'), false);
});

test('a section says what it still holds, however deep', () => {
  assert.deepEqual(
    sampleContent({
      title: 'Book a call',
      items: [{ href: 'https://example.com/book.' }],
      image: { src: 'https://levuche.com/examples/desk.jpg' },
    }),
    [SAMPLE_LINK, SAMPLE_PICTURE]
  );
  // A link inside rich text counts too.
  assert.deepEqual(
    sampleContent({
      body: '<p>Pins on <a href="https://www.pinterest.com/example">Pinterest</a></p>',
    }),
    [SAMPLE_LINK]
  );
  assert.deepEqual(
    sampleContent({
      src: `${appUrl}/files/0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10`,
      href: 'https://maya.studio',
    }),
    []
  );
  assert.deepEqual(sampleContent(null), []);
});

test('only the sections that still hold example content are listed', () => {
  const draft: SiteSnapshot = {
    theme: {},
    pages: [
      {
        id: 'page-1',
        path: '',
        title: 'Home',
        frame: 'column',
        hidden: false,
        layouts: {},
        blocks: [
          {
            id: 'block-1',
            type: 'site-image',
            props: { src: 'https://levuche.com/examples/desk.jpg' },
          },
          {
            id: 'block-2',
            type: 'site-image',
            props: {
              src: `${appUrl}/files/0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10`,
            },
          },
        ],
      },
    ],
  };
  const found = exampleLeftovers(draft);
  assert.equal(found.length, 1);
  assert.equal(found[0].blockId, 'block-1');
  assert.deepEqual(found[0].what, [SAMPLE_PICTURE]);
  assert.ok(found[0].label);
  assert.equal('page' in found[0], false, 'one page is not named');

  // With several pages, each line says which one it's on (#1500).
  const shop = { ...draft.pages[0], id: 'page-2', path: 'shop', title: 'Shop' };
  const several = exampleLeftovers({ ...draft, pages: [...draft.pages, shop] });
  assert.deepEqual(
    several.map((left) => left.page),
    [
      { id: 'page-1', title: 'Home' },
      { id: 'page-2', title: 'Shop' },
    ]
  );
});
