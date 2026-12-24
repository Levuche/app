// The "Make yours" band an example page ends with stays out of its copies
// (#1107). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMakeYoursLink, withoutMakeYours } from './make-yours.ts';

const MAKE = 'https://app.levuche.com/new?showcase=christmas-mom&quick=1';

test('only Make a page on the app counts as a "Make yours" link', () => {
  for (const href of [
    MAKE,
    'https://app.levuche.com/new',
    'https://app.levuche.com/new/?showcase=abc',
    'https://app.levuche.com/like/maya',
  ])
    assert.equal(isMakeYoursLink(href), true, href);
  for (const href of [
    'https://app.levuche.com/newsletter',
    'https://app.levuche.com/sites',
    'https://levuche.com/showcases',
    'https://shop.example/new?showcase=1',
    'https://app.levuche.com.evil.example/new',
    '/new',
    'not a link',
  ])
    assert.equal(isMakeYoursLink(href), false, href);
});

test('a section that leads to Make a page is left out, wherever the link sits', () => {
  for (const props of [
    { title: 'Make yours for $9', href: MAKE },
    { title: 'Make yours', button: { label: 'Start', href: MAKE } },
    {
      body: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Make yours',
                marks: [{ type: 'link', attrs: { href: MAKE } }],
              },
            ],
          },
        ],
      },
    },
    { links: [{ label: 'Make yours', href: MAKE }] },
  ])
    assert.equal(withoutMakeYours({ type: 'x', props }), null);
});

test('a list keeps its other items, and any other section is not touched', () => {
  const kept = { label: 'My shop', href: 'https://shop.example/' };
  assert.deepEqual(
    withoutMakeYours({
      type: 'link-list',
      props: { title: 'Links', links: [kept, { label: 'Yours', href: MAKE }] },
    }),
    { type: 'link-list', props: { title: 'Links', links: [kept] } }
  );
  const plain = { type: 'text-block', props: { body: 'Merry Christmas, Mom' } };
  assert.equal(withoutMakeYours(plain), plain);
  const empty = { type: 'spacer', props: null };
  assert.equal(withoutMakeYours(empty), empty);
});
