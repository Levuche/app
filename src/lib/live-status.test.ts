// A live status on any section (C9, next ui release): every section offers
// "Live status" in the Style tab of the editor's panel, set by hand or from
// opening hours in a time zone. An AI agent can set one and is told plainly
// when it won't work, and it is saved with the section. Run with `npm test`.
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

const BY_HAND = { state: 'online' };

const FROM_HOURS = {
  source: 'hours',
  state: 'open',
  hours: [
    { from: '09:00', to: '17:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'] },
    { from: '22:00', to: '02:00', days: ['fri'] },
  ],
  zone: 'Asia/Kolkata',
  offState: 'closed',
  offLabel: 'Back Monday',
  style: 'pill',
  on: 'card',
  corner: 'top-end',
  overlap: 'edge',
  color: '#15803d',
};

test('every section offers a live status on Style, with all its parts', () => {
  for (const type of SECTIONS) {
    const field = blockPanel(type)?.look.find((f) => f.name === 'presence');
    assert.ok(field, type);
    assert.equal(field.type, 'group');
    assert.equal(field.label, 'Live status');
    const names =
      field.type === 'group' ? field.fields.map((one) => one.name) : [];
    for (const part of ['source', 'state', 'label', 'hours', 'zone', 'on'])
      assert.ok(names.includes(part), `${type}: ${part}`);
    const hours =
      field.type === 'group'
        ? field.fields.find((one) => one.name === 'hours')
        : undefined;
    assert.equal(hours?.type, 'list', type);
    assert.equal(panelOfPath(type, 'presence.state'), 'style');
  }
});

test('an agent is told about the live status, and can set one', () => {
  for (const type of SECTIONS) {
    const schema = sectionSettingsSchema(type) as {
      properties?: Record<string, { title?: string }>;
    };
    assert.equal(schema.properties?.presence?.title, 'Live status', type);
    assert.deepEqual(settingsProblems(type, { presence: BY_HAND }), [], type);
    assert.deepEqual(
      settingsProblems(type, { presence: FROM_HOURS }),
      [],
      type
    );
  }
});

test('a live status that would not work is refused, and says which', () => {
  const problems = [
    settingsProblems('link-card', { presence: { state: 'sleeping' } }),
    settingsProblems('link-card', { presence: { label: 'Here' } }),
    settingsProblems('link-card', {
      presence: { ...FROM_HOURS, color: 'red; x' },
    }),
    settingsProblems('link-card', {
      presence: { ...FROM_HOURS, corner: 'middle' },
    }),
  ];
  for (const found of problems) {
    assert.ok(found.length > 0, JSON.stringify(found));
    assert.match(found.join(' '), /live status/i);
  }
});

test('the live status is saved with the section', () => {
  const props = {
    title: 'Book a free call',
    price: 'Free',
    href: 'https://example.com/book',
    presence: FROM_HOURS,
  };
  assert.deepEqual(savedProps('booking-card', props)?.presence, FROM_HOURS);
});
