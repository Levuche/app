// Every section's look, set once for the page (#770): read and checked the
// way a section's own Shadow, Card style, Button style and Badge style are.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { readSectionDefaults, SECTION_DEFAULT_KEYS, sectionDefaultsProblems } =
  await import('./section-defaults.ts');

test('the page’s section defaults are ui’s own four', () => {
  assert.deepEqual(SECTION_DEFAULT_KEYS, [
    'shadow',
    'surface',
    'buttonStyle',
    'badge',
  ]);
});

test('nothing set reads as nothing, so every section draws as before', () => {
  for (const raw of [undefined, null, 'md', [], {}, { badge: {} }])
    assert.equal(readSectionDefaults(raw), undefined);
});

test('saved section defaults keep only what fits a section’s own fields', () => {
  assert.deepEqual(
    readSectionDefaults({
      shadow: 'md',
      buttonStyle: { fill: '#112233', ink: '#ffffff' },
      badge: { tilt: -4, color: 'red; x', words: 'New' },
      junk: 1,
    }),
    {
      shadow: 'md',
      buttonStyle: { fill: '#112233', ink: '#ffffff' },
      badge: { tilt: -4 },
    }
  );
  assert.equal(readSectionDefaults({ shadow: 'huge' }), undefined);
});

test('what an agent sends is checked, part by part', () => {
  assert.deepEqual(
    sectionDefaultsProblems({ shadow: 'sm', surface: null }),
    []
  );
  const problems = sectionDefaultsProblems({
    shadow: 'huge',
    badge: { tilt: 45, words: 'New' },
    tone: 'band',
  });
  assert.equal(problems.length, 4);
  assert.match(problems[0], /“shadow” \(Shadow\) doesn’t fit/);
  assert.match(problems[1], /has no part “words”/);
  assert.match(problems[2], /“tilt” \(Tilt\) doesn’t fit/);
  assert.match(problems[3], /“tone” isn’t one of/);
  assert.deepEqual(sectionDefaultsProblems('md'), [
    'Send section_defaults as an object.',
  ]);
});
