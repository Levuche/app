// Badges on any section (C3; line, size, spacing, caps and move since ui
// 0.21.0): every section offers "Badge" in the Style tab of the editor's
// panel, an AI agent can set one and is told plainly when it won't work,
// and it is saved with the section.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { blockPanel, savedProps, settingsProblems } =
  await import('./blocks.ts');
const { panelOfPath } = await import('./setting-panels.ts');
const { sectionSettingsSchema } = await import('./agent/draft-tools.ts');

const SECTIONS = [
  'link-card',
  'featured-link',
  'membership-card',
  'booking-card',
  'link-list',
  'text-block',
  'creator-header',
];

const POPULAR = {
  text: '★ Most popular',
  color: '#16a34a',
  place: 'edge',
  corner: 'top-start',
  tilt: -4,
  until: '2026-12-31',
};

test('every section offers a badge on Style, with all its parts', () => {
  for (const type of SECTIONS) {
    const field = blockPanel(type)?.look.find((f) => f.name === 'tag');
    assert.ok(field, type);
    assert.equal(field.type, 'group');
    assert.equal(field.label, 'Badge');
    const names =
      field.type === 'group' ? field.fields.map((one) => one.name) : [];
    assert.deepEqual(
      names,
      [
        'text',
        'color',
        'darkColor',
        'style',
        'place',
        'corner',
        'tilt',
        'line',
        'lineWidth',
        'size',
        'spacing',
        'caps',
        'x',
        'y',
        'until',
      ],
      type
    );
    assert.equal(panelOfPath(type, 'tag.text'), 'style');
  }
});

test('an agent is told about the badge, and can set one', () => {
  for (const type of SECTIONS) {
    const schema = sectionSettingsSchema(type) as {
      properties?: Record<string, { title?: string; maxLength?: number }>;
    };
    assert.equal(schema.properties?.tag?.title, 'Badge', type);
    assert.deepEqual(settingsProblems(type, { tag: POPULAR }), [], type);
  }
});

test('a badge that would not work is refused, and says which', () => {
  const problems = [
    settingsProblems('link-card', { tag: { ...POPULAR, place: 'floating' } }),
    settingsProblems('link-card', { tag: { ...POPULAR, tilt: 45 } }),
    settingsProblems('link-card', { tag: { ...POPULAR, until: 'soon' } }),
    settingsProblems('link-card', { tag: { ...POPULAR, color: 'red; x' } }),
    settingsProblems('link-card', { tag: { place: 'edge' } }),
    settingsProblems('link-card', {
      tag: {
        ...POPULAR,
        text: 'A badge far too long to read at a glance, at all',
      },
    }),
  ];
  for (const found of problems) {
    assert.ok(found.length > 0, JSON.stringify(found));
    assert.match(found.join(' '), /badge/i);
  }
});

test('the badge is saved with the section', () => {
  const props = {
    href: 'https://example.com/guides',
    title: 'All 13 guides',
    tag: POPULAR,
  };
  assert.deepEqual(savedProps('link-card', props)?.tag, POPULAR);
});
