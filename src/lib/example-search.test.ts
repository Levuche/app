import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Example } from '@levuche/ui';
import { EVERY_KIND, findExamples } from './example-search.ts';

const kinds = [
  { id: 'food', title: 'Food and cooking' },
  { id: 'music', title: 'Music and DJs' },
];
const example = (name: string, tagline: string) =>
  ({ name, tagline }) as Example;
const catalog: Record<string, Example[]> = {
  food: [
    example('Tamarind Table', 'Weeknight dinners'),
    example('Café Lumen', 'Slow coffee'),
    example('Crumb Theory', 'Bread, explained'),
  ],
  music: [example('Night Tram', 'Synth sets')],
};
const names = (kind: string, search = '') =>
  findExamples(kinds, (id) => catalog[id] ?? [], kind, search).map(
    (one) => one.name
  );

test('every kind starts with one of each, and a kind shows its own', () => {
  assert.deepEqual(names(EVERY_KIND), [
    'Tamarind Table',
    'Night Tram',
    'Café Lumen',
    'Crumb Theory',
  ]);
  assert.deepEqual(names('music'), ['Night Tram']);
});

test('a search needs every word, and reads past accents and case', () => {
  assert.deepEqual(names(EVERY_KIND, 'cafe'), ['Café Lumen']);
  assert.deepEqual(names(EVERY_KIND, '  BREAD crumb '), ['Crumb Theory']);
  // The kind's own name counts too.
  assert.deepEqual(names(EVERY_KIND, 'djs'), ['Night Tram']);
  assert.deepEqual(names('music', 'bread'), []);
});
