// The page's design (#3): reading a saved theme, and the changes the Design
// tab makes. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  designFont,
  designTheme,
  hasOwnColors,
  lookDesign,
  mix,
  readDesign,
  readableOn,
  withAccent,
  withBackground,
  withFont,
  withLookColors,
} = await import('./design.ts');
const { contrastIssues, SITE_LOOK_NAMES } = await import('@levuche/ui');

test('a saved theme keeps only what the page may use', () => {
  assert.deepEqual(readDesign(null), {});
  assert.deepEqual(readDesign('clean'), {});
  assert.deepEqual(
    readDesign({
      look: 'night',
      scheme: 'dark',
      colors: { bg: '#000', accent: 'red; background: url(x)', nope: '#fff' },
      corners: 'round',
      buttonShape: 'blob',
      cards: 'glass',
      font: 'Georgia, serif',
      displayFont: 'x;}body{',
      language: 'pt-BR',
      extra: true,
    }),
    {
      look: 'night',
      scheme: 'dark',
      colors: { bg: '#000' },
      corners: 'round',
      cards: 'glass',
      font: 'Georgia, serif',
      language: 'pt-BR',
    }
  );
  assert.deepEqual(readDesign({ look: 'neon', language: 'en us' }), {});
});

test('a page that never picked a look draws as before', () => {
  assert.deepEqual(designTheme({}), {});
  assert.equal(designFont({}), undefined);
  assert.equal(hasOwnColors({}), false);
});

test('every look reads well, and starts with its own colours', () => {
  for (const name of SITE_LOOK_NAMES) {
    const design = lookDesign(name);
    assert.equal(design.look, name);
    assert.deepEqual(contrastIssues(designTheme(design)), [], name);
    assert.equal(hasOwnColors(design), false, name);
    assert.ok(designFont(design), name);
  }
});

test('a new accent goes on buttons and links, and stays readable', () => {
  for (const accent of ['#ffeb3b', '#1d4ed8', '#ffffff', '#000000']) {
    for (const name of SITE_LOOK_NAMES) {
      const design = withAccent(lookDesign(name), accent);
      assert.deepEqual(
        contrastIssues(designTheme(design)),
        [],
        `${name} ${accent}`
      );
      assert.equal(hasOwnColors(design), true);
    }
  }
  const blue = withAccent(lookDesign('clean'), '#1d4ed8');
  assert.equal(blue.colors?.accent, '#1d4ed8');
  assert.equal(blue.colors?.link, '#1d4ed8');
  assert.equal(blue.colors?.onAccent, '#ffffff');
  assert.equal(withAccent(blue, 'url(x)'), blue);
});

test('a new page colour sets light or dark, and the words follow', () => {
  for (const bg of ['#000000', '#ffffff', '#1e293b', '#fde68a', '#7c3aed']) {
    for (const name of SITE_LOOK_NAMES) {
      const design = withBackground(lookDesign(name), bg);
      assert.equal(design.colors?.bg, bg);
      assert.deepEqual(
        contrastIssues(designTheme(design)),
        [],
        `${name} ${bg}`
      );
    }
  }
  assert.equal(withBackground(lookDesign('clean'), '#000000').scheme, 'dark');
  assert.equal(withBackground(lookDesign('night'), '#ffffff').scheme, 'light');
  // Words already readable on the new colour stay as they were.
  assert.equal(
    withBackground(lookDesign('clean'), '#f8fafc').colors?.text,
    '#0f172a'
  );
  // Starting from no look works too.
  assert.deepEqual(contrastIssues(designTheme(withBackground({}, '#111'))), []);
});

test('going back to the look keeps the font', () => {
  const changed = withFont(withAccent(lookDesign('soft'), '#ff0000'), 'code');
  const back = withLookColors(changed);
  assert.equal(hasOwnColors(back), false);
  assert.equal(designFont(back), 'code');
  assert.equal(back.look, 'soft');
});

test('a font replaces the look’s second font', () => {
  const bold = lookDesign('bold');
  assert.ok(bold.displayFont);
  const book = withFont(bold, 'book');
  assert.equal(designFont(book), 'book');
  assert.equal(book.displayFont, undefined);
});

test('colours mix and pick readable words', () => {
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(mix('#ff0000', '#ff0000', 0.3), '#ff0000');
  assert.equal(readableOn('#000000'), '#ffffff');
  assert.equal(readableOn('#ffff00'), '#111111');
});
