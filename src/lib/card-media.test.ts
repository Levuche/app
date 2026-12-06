// Media beside a card's words (C4, ui 0.16.0): link, featured, booking,
// membership and text cards offer "Beside the words" in the editor's panel
// (a picture, an icon, a round photo, or up to three pictures stacked or
// fanned out), an AI agent can set it and is told plainly when a value
// won't fit, and its pictures are found like any other. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { blockPanel, pictureAddresses, savedProps, settingsProblems } =
  await import('./blocks.ts');

// The action card takes it too, once Add a section offers it.
const CARDS = [
  'link-card',
  'featured-link',
  'booking-card',
  'membership-card',
  'text-block',
];

const FAN = {
  type: 'covers',
  covers: [
    { src: 'https://example.com/a.jpg', alt: 'Brand guide' },
    { src: 'https://example.com/b.jpg' },
    { src: 'https://example.com/c.jpg', alt: 'AI guide' },
  ],
  place: 'top',
  size: 'lg',
};

test('each card offers media in its panel: kind, picture, place and size', () => {
  for (const type of CARDS) {
    const field = blockPanel(type)?.settings.find((f) => f.name === 'media');
    assert.ok(field, type);
    assert.equal(field.type, 'group');
    const names =
      field.type === 'group' ? (field.fields ?? []).map((f) => f.name) : [];
    for (const name of [
      'type',
      'src',
      'alt',
      'icon',
      'covers',
      'place',
      'size',
    ])
      assert.ok(names.includes(name), `${type} ${name}`);
  }
  // Sections that aren't cards don't grow it.
  const header = blockPanel('creator-header')?.settings ?? [];
  assert.equal(
    header.some((f) => f.name === 'media'),
    false
  );
});

test('an agent can set each kind on a card', () => {
  const kinds = [
    FAN,
    { type: 'stack', covers: FAN.covers },
    { type: 'picture', src: 'https://example.com/cover.jpg', alt: 'Cover' },
    { type: 'icon', icon: '📦', place: 'end', size: 'sm' },
    { type: 'photo', name: 'Gui Paulino', live: true },
  ];
  for (const type of CARDS)
    for (const media of kinds)
      assert.deepEqual(
        settingsProblems(type, { media }),
        [],
        `${type} ${media.type}`
      );
});

test('media that would not fit is refused', () => {
  for (const media of [
    { type: 'video' },
    { type: 'picture', place: 'middle' },
    { type: 'picture', size: 'xl' },
    { type: 'covers', covers: [...FAN.covers, { src: '/d.jpg' }] },
  ])
    assert.ok(
      settingsProblems('link-card', { media }).length > 0,
      JSON.stringify(media)
    );
});

test('an agent is told which part of the media does not fit', () => {
  const words = (media: object) =>
    settingsProblems('booking-card', { media }).join(' | ');
  assert.match(words({ type: 'video' }), /Beside the words.*type/);
  assert.match(
    words({ type: 'covers', covers: [...FAN.covers, { src: '/d.jpg' }] }),
    /at most 3/
  );
});

test('the media is saved with the card and its pictures are found', () => {
  const props = {
    href: 'https://example.com/guides',
    title: 'All 13 guides',
    media: FAN,
  };
  assert.deepEqual(savedProps('link-card', props)?.media, FAN);
  const pictures = pictureAddresses('link-card', props);
  for (const cover of FAN.covers) assert.ok(pictures.includes(cover.src));
});
