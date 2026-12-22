// The font picker's lists (ui#464): what it offers, how search and filters
// narrow it, the pairs, and the 20-family cap. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  choiceFamily,
  choiceLabel,
  choiceStack,
  filterFonts,
  groupFonts,
  overFontLimit,
  pickerFonts,
  pickerPairs,
  PICKER_SCRIPTS,
  previewLanguage,
  previewWords,
  SAMPLE_WORDS,
  wordsScript,
} = await import('./font-picker.ts');
const { FONT_CATALOGUE, FONT_PAIRS, SITE_FONTS, MAX_CATALOGUE_FONTS } =
  await import('@levuche/ui');

test('it lists own fonts first, then free fonts, then device fonts', () => {
  const fonts = pickerFonts(['Brand Sans']);
  assert.equal(fonts.length, 1 + FONT_CATALOGUE.length + SITE_FONTS.length);
  assert.deepEqual(
    groupFonts(fonts).map((one) => one.group),
    ['own', 'free', 'device']
  );
  assert.equal(fonts[0].choice, 'Brand Sans');
  assert.equal(fonts[1].choice, `g:${FONT_CATALOGUE[0].id}`);
  assert.equal(fonts.at(-1)?.choice, SITE_FONTS.at(-1)?.id);
  // Every choice is different, so a radio group can't mix two up.
  assert.equal(new Set(fonts.map((font) => font.choice)).size, fonts.length);
});

test('search ignores case and accents', () => {
  const found = filterFonts(pickerFonts(), { query: 'PLAYFAIR' });
  assert.deepEqual(
    found.map((font) => font.choice),
    ['g:playfair-display']
  );
  assert.equal(
    filterFonts(pickerFonts(), { query: 'nothing like it' }).length,
    0
  );
});

test('a kind keeps that kind only, leaving out own fonts', () => {
  const mono = filterFonts(pickerFonts(['Brand Sans']), { category: 'mono' });
  assert.ok(mono.length >= 2);
  assert.ok(mono.every((font) => font.category === 'mono'));
  assert.ok(mono.some((font) => font.choice === 'g:jetbrains-mono'));
  assert.ok(mono.some((font) => font.group === 'device'));
  const hand = filterFonts(pickerFonts(), { category: 'handwriting' });
  assert.ok(hand.some((font) => font.choice === 'g:caveat'));
});

test('Hindi keeps fonts that draw Devanagari, and own fonts', () => {
  const hindi = filterFonts(pickerFonts(['Brand Sans']), {
    script: 'devanagari',
  });
  assert.ok(hindi.some((font) => font.choice === 'g:mukta'));
  assert.ok(hindi.some((font) => font.choice === 'Brand Sans'));
  assert.ok(!hindi.some((font) => font.group === 'device'));
  assert.ok(
    hindi
      .filter((font) => font.group === 'free')
      .every((font) => font.scripts?.includes('devanagari'))
  );
  // Latin keeps device fonts.
  const latin = filterFonts(pickerFonts(), { script: 'latin' });
  assert.ok(latin.some((font) => font.group === 'device'));
});

test('each language filter finds its free fonts (#1153)', () => {
  for (const script of PICKER_SCRIPTS) {
    if (script === 'all') continue;
    const free = filterFonts(pickerFonts(), { script }).filter(
      (font) => font.group === 'free'
    );
    assert.ok(free.length >= 2, `${script}: at least two free fonts`);
    assert.ok(free.every((font) => font.scripts?.includes(script)));
  }
  const japanese = filterFonts(pickerFonts(), { script: 'japanese' });
  assert.ok(japanese.some((font) => font.choice === 'g:noto-sans-jp'));
});

test('the preview shows the creator’s words, or the script’s own sample', () => {
  assert.equal(wordsScript('Hello'), undefined);
  assert.equal(wordsScript('مرحبا'), 'arabic');
  assert.equal(wordsScript('こんにちは'), 'japanese');
  assert.equal(wordsScript('வணக்கம்'), 'tamil');
  // Typed words always win.
  assert.equal(previewWords('tamil', 'Mine', 'Page'), 'Mine');
  // The page's words show when they're in the script being looked at.
  assert.equal(previewWords('arabic', '', 'مرحبا بكم'), 'مرحبا بكم');
  // English words on a Bengali filter show Bengali instead.
  assert.equal(previewWords('bengali', '', 'Hello'), SAMPLE_WORDS.bengali);
  assert.equal(previewWords('all', '', 'Hello'), 'Hello');
  assert.equal(previewWords('all', '', undefined), SAMPLE_WORDS.latin);
  for (const script of PICKER_SCRIPTS) {
    if (script === 'all' || script === 'latin') continue;
    assert.equal(wordsScript(SAMPLE_WORDS[script]), script, script);
  }
  assert.equal(previewLanguage(SAMPLE_WORDS.gujarati), 'gu');
  assert.equal(previewLanguage('Hello'), undefined);
});

test('a choice has a label and a font list to draw it in', () => {
  assert.equal(choiceLabel('g:inter'), 'Inter');
  assert.match(choiceStack('g:inter') ?? '', /^'Inter', /);
  assert.equal(choiceLabel(SITE_FONTS[0].id), SITE_FONTS[0].label);
  assert.equal(choiceStack(SITE_FONTS[0].id), SITE_FONTS[0].stack);
  assert.equal(choiceLabel('Brand Sans', ['Brand Sans']), 'Brand Sans');
  assert.equal(choiceLabel('g:not-a-font'), undefined);
  assert.equal(choiceLabel(null), undefined);
  assert.equal(choiceFamily('g:inter')?.family, 'Inter');
  assert.equal(choiceFamily('inter'), undefined);
});

test('pairs come general first, then by script', () => {
  const groups = pickerPairs();
  assert.equal(groups[0].script, 'all');
  for (const script of [
    'devanagari',
    'gujarati',
    'bengali',
    'tamil',
    'arabic',
    'japanese',
  ])
    assert.ok(
      groups.some((one) => one.script === script),
      script
    );
  assert.equal(
    groups.reduce((sum, one) => sum + one.pairs.length, 0),
    FONT_PAIRS.length
  );
});

test('a page can use at most 20 free families', () => {
  const used = FONT_CATALOGUE.slice(0, MAX_CATALOGUE_FONTS).map(
    (family) => family.id
  );
  const next = FONT_CATALOGUE[MAX_CATALOGUE_FONTS].id;
  assert.equal(overFontLimit(`g:${next}`, used), true);
  // One it already uses, a device font or an own font is always fine.
  assert.equal(overFontLimit(`g:${used[0]}`, used), false);
  assert.equal(overFontLimit(SITE_FONTS[0].id, used), false);
  assert.equal(overFontLimit('Brand Sans', used), false);
  assert.equal(overFontLimit(`g:${next}`, used.slice(1)), false);
});
