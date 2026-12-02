// Settings shown only once another is set (#177). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { OFFERED_BLOCKS, blockPanel } = await import('./blocks.ts');
const { dependsOn, fieldShows } = await import('./field-shows.ts');

type Field = import('@levuche/ui').SettingField;

const fieldsOf = (type: string, list?: string): readonly Field[] => {
  const settings = blockPanel(type)!.settings;
  if (!list) return settings;
  const field = settings.find((f) => f.name === list);
  return field?.type === 'list' ? (field.fields ?? []) : [];
};

const shows = (type: string, name: string, values: object, list?: string) => {
  const fields = fieldsOf(type, list);
  const field = fields.find((f) => f.name === name)!;
  assert.ok(field, `${type}.${name}`);
  return fieldShows(field, fields, values as Record<string, unknown>);
};

test('the tick’s screen-reader words show only with the tick', () => {
  assert.equal(shows('creator-header', 'verifiedLabel', {}), false);
  assert.equal(
    shows('creator-header', 'verifiedLabel', { verified: true }),
    true
  );
});

test('a turn’s speed shows only with words to turn', () => {
  assert.equal(
    shows('creator-header', 'wordRingSpeed', { wordRing: ' ' }),
    false
  );
  assert.equal(
    shows('creator-header', 'wordRingSpeed', { wordRing: 'Hi there' }),
    true
  );
});

test('paid and nofollow show once the link is filled, in a list item too', () => {
  assert.equal(shows('link-card', 'sponsored', {}), false);
  assert.equal(
    shows('link-card', 'nofollow', { href: 'https://a.example' }),
    true
  );
  assert.equal(shows('link-list', 'sponsored', {}, 'links'), false);
  assert.equal(
    shows('link-list', 'sponsored', { href: 'https://a.example' }, 'links'),
    true
  );
});

test('the others: badge words, download words, picture words, map, subject', () => {
  assert.equal(shows('membership-card', 'featuredLabel', {}), false);
  assert.equal(
    shows('membership-card', 'featuredLabel', { featured: true }),
    true
  );
  // The download button is on unless turned off.
  assert.equal(shows('qr-code', 'downloadLabel', {}), true);
  assert.equal(shows('qr-code', 'downloadLabel', { download: false }), false);
  assert.equal(shows('link-card', 'imageAlt', {}), false);
  assert.equal(
    shows('link-card', 'imageAlt', { image: 'https://a.example/a.png' }),
    true
  );
  assert.equal(shows('map-card', 'mapStyle', { showMap: false }), false);
  assert.equal(
    shows('message-card', 'subject', { channel: 'whatsapp' }),
    false
  );
  assert.equal(shows('message-card', 'subject', { channel: 'email' }), true);
});

test('every setting depended on is beside the one that depends on it', () => {
  const walk = (fields: readonly Field[], at: string) => {
    for (const field of fields) {
      dependsOn(field, fields); // never throws
      if ((field.type === 'list' || field.type === 'group') && field.fields)
        walk(field.fields, `${at}.${field.name}`);
    }
  };
  for (const type of OFFERED_BLOCKS) walk(blockPanel(type)!.settings, type);
  // A setting whose pair isn't beside it always shows.
  assert.equal(
    fieldShows({ name: 'sponsored', label: 'Paid', type: 'toggle' }, [], {}),
    true
  );
});

test('ui’s own hint: a list of values, or filled (Levuche/ui#133)', () => {
  const kind = {
    name: 'kind',
    label: 'Kind',
    type: 'choice',
    options: ['none', 'gradient', 'pattern'],
    default: 'none',
  } as Field;
  const angle = {
    name: 'angle',
    label: 'Angle',
    type: 'number',
    when: { field: 'kind', is: ['gradient', 'pattern'] },
  } as unknown as Field;
  const alt = {
    name: 'alt',
    label: 'Words for the picture',
    type: 'text',
    when: { field: 'src', filled: true },
  } as unknown as Field;
  const src = { name: 'src', label: 'Picture', type: 'picture' } as Field;
  const fields = [kind, angle, src, alt];
  // The default counts while nothing is picked.
  assert.equal(fieldShows(angle, fields, {}), false);
  assert.equal(fieldShows(angle, fields, { kind: 'pattern' }), true);
  assert.equal(fieldShows(angle, fields, { kind: 'none' }), false);
  assert.equal(fieldShows(alt, fields, {}), false);
  assert.equal(fieldShows(alt, fields, { src: '  ' }), false);
  assert.equal(fieldShows(alt, fields, { src: '/files/a' }), true);
  // A hint about the group's neighbour (../name) isn't followed here.
  const outside = {
    ...alt,
    when: { field: '../src', filled: true },
  } as unknown as Field;
  assert.equal(fieldShows(outside, fields, {}), true);
});
