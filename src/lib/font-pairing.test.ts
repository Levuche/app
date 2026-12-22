// Font pairs an AI agent offers (app#1154): which letters a page needs,
// moods in the creator's words, and pairs ranked for them. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { moodsIn, pairScript, suggestFontPairs } =
  await import('./font-pairing.ts');
const { readDesign } = await import('./design.ts');
const { SAMPLE_WORDS } = await import('./font-picker.ts');

test('moods come from the creator’s own words', () => {
  assert.deepEqual(moodsIn('Calm and classic, nothing loud'), [
    'calm',
    'classic',
    'bold',
  ]);
  assert.deepEqual(moodsIn('something fun and quiet'), ['playful', 'calm']);
  assert.deepEqual(moodsIn(''), []);
  assert.deepEqual(moodsIn(undefined), []);
});

test('the letters come from the page language, else most of its words', () => {
  assert.equal(
    pairScript(readDesign({ language: 'hi' }), 'Hello'),
    'devanagari'
  );
  assert.equal(pairScript(readDesign({ language: 'ar' }), ''), 'arabic');
  // An English page written mostly in Tamil needs Tamil letters.
  assert.equal(pairScript(readDesign({}), 'வணக்கம் நண்பர்களே Hi'), 'tamil');
  // Chinese characters are drawn by the Japanese fonts.
  assert.equal(pairScript(readDesign({}), '東京の写真'), 'japanese');
  assert.equal(pairScript(readDesign({}), 'Hello there'), 'latin');
  // A language the catalogue has no pairs for falls back to the words.
  assert.equal(pairScript(readDesign({ language: 'ko' }), 'Hello'), 'latin');
});

test('a calm Hindi page gets Hindi pairs, the calm one first', () => {
  const found = suggestFontPairs({
    design: readDesign({ language: 'hi' }),
    words: 'नमस्ते',
    mood: 'calm',
  });
  assert.equal(found.script, 'devanagari');
  assert.deepEqual(found.moods, ['calm']);
  assert.equal(found.pairs.length, 3);
  assert.equal(found.pairs[0].pair, 'hindi-classic');
  assert.match(
    found.pairs[0].why,
    /^Calm, as asked; both fonts have Hindi letters\.$/
  );
  assert.equal(found.pairs[0].sample, SAMPLE_WORDS.devanagari);
  assert.deepEqual(found.pairs[0].apply, { font_pair: 'hindi-classic' });
  assert.equal(found.pairs[0].heading_font.font, 'g:tiro-devanagari-hindi');
});

test('a look and a mood rank the general pairs', () => {
  const soft = suggestFontPairs({
    design: readDesign({ look: 'soft' }),
    words: 'Hi',
  });
  assert.equal(soft.pairs[0].pair, 'soft-friendly');
  const luxury = suggestFontPairs({
    design: readDesign({ look: 'soft' }),
    words: 'Hi',
    mood: 'premium',
    count: 5,
  });
  assert.equal(luxury.pairs.length, 5);
  assert.equal(luxury.pairs[0].pair, 'luxury-premium');
  for (const one of luxury.pairs) assert.ok(!one.pair.startsWith('hindi'));
});

test('a script with few ready pairs gets pairs made from its fonts', () => {
  const found = suggestFontPairs({
    design: readDesign({ language: 'bn' }),
    words: '',
    count: 3,
  });
  assert.equal(found.script, 'bengali');
  assert.equal(found.pairs[0].pair, 'bengali-modern');
  assert.ok(found.pairs.length >= 2);
  const made = found.pairs.find((one) => one.pair.includes('+'));
  assert.ok(made);
  assert.deepEqual(made.apply, {
    heading_font: made.heading_font.font,
    body_font: made.body_font.font,
  });
  assert.equal(
    made.pair,
    `${made.heading_font.font.slice(2)}+${made.body_font.font.slice(2)}`
  );
});
