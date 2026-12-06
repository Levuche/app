// Buttons inside a card (C2, ui 0.16.0): link, featured, picture, video and
// text cards offer "Buttons" in the editor's panel, an AI agent can set them
// and is told plainly when a button won't work, and the Publish sheet lists
// where they go. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { blockPanel, linkAddresses, savedProps, settingsProblems } =
  await import('./blocks.ts');

// The video tile takes buttons too, once Add a section offers it.
const CARDS = [
  'link-card',
  'featured-link',
  'site-image',
  'youtube-video',
  'text-block',
];

const TWO = [
  { label: 'Watch trailer', href: 'https://example.com/trailer' },
  { label: 'Buy ticket', href: '/tickets', style: 'outline' },
];

test('each card offers buttons in its panel, with words, link and style', () => {
  for (const type of CARDS) {
    const field = blockPanel(type)?.settings.find((f) => f.name === 'actions');
    assert.ok(field, type);
    assert.equal(field.type, 'list');
    assert.equal(field.type === 'list' ? field.max : 0, 2);
    const names =
      field.type === 'list' ? (field.fields ?? []).map((f) => f.name) : [];
    for (const name of ['label', 'href', 'style'])
      assert.ok(names.includes(name), `${type} ${name}`);
  }
  // Sections that aren't cards don't grow a Buttons setting.
  const header = blockPanel('creator-header')?.settings ?? [];
  assert.equal(
    header.some((f) => f.name === 'actions'),
    false
  );
});

test('an agent can set two buttons on a card', () => {
  for (const type of CARDS)
    assert.deepEqual(settingsProblems(type, { actions: TWO }), [], type);
});

test('a button that would not work is refused, and says which', () => {
  const problems = settingsProblems('featured-link', {
    actions: [{ label: 'Click', href: 'javascript:alert(1)' }],
  });
  assert.ok(problems.length > 0);
  assert.ok(problems.join(' ').includes('Buttons'), problems.join(' | '));
  assert.ok(
    settingsProblems('text-block', {
      actions: [{ label: 'Read more', href: '/about', style: 'neon' }],
    }).length > 0
  );
});

test('the buttons are saved with the card and their links listed for Publish', () => {
  const props = {
    href: 'https://example.com/festival',
    title: 'Chai Festival',
    actions: TWO,
  };
  assert.deepEqual(savedProps('featured-link', props)?.actions, TWO);
  const links = linkAddresses('featured-link', props);
  assert.ok(links.includes('https://example.com/trailer'));
  assert.ok(links.includes('/tickets'));
});
