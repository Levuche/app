// A live page's <html lang> and color-scheme follow its design (#252,
// #285). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  colorScheme,
  designColors,
  lookDesign,
  pageLanguage,
  pageRootStyle,
  readDesign,
} = await import('./design.ts');

test('the page’s language is its lang, English when unset (#252)', () => {
  assert.equal(pageLanguage(readDesign({ language: 'hi' })), 'hi');
  assert.equal(pageLanguage(readDesign({ language: 'pt-BR' })), 'pt-BR');
  assert.equal(pageLanguage(readDesign({})), 'en');
  // Anything that isn't a language tag is never written into the page.
  assert.equal(pageLanguage(readDesign({ language: '"><script>' })), 'en');
  assert.equal(pageLanguage(readDesign(null)), 'en');
});

test('a Night page tells the browser it is dark (#285)', () => {
  assert.equal(colorScheme(readDesign(lookDesign('night'))), 'dark');
});

test('light looks and a page with no look stay light', () => {
  assert.equal(colorScheme(readDesign(lookDesign('clean'))), 'light');
  assert.equal(colorScheme(readDesign({})), 'light');
});

test('a page that follows the visitor’s device is light dark', () => {
  assert.equal(
    colorScheme(readDesign(lookDesign('clean', 'auto'))),
    'light dark'
  );
});

test('a dark page colour the creator picked is dark, a pale one light', () => {
  assert.equal(colorScheme(readDesign({ colors: { bg: '#101418' } })), 'dark');
  assert.equal(colorScheme(readDesign({ colors: { bg: '#fdf6ec' } })), 'light');
});

test('a Night page’s <html> is dark and the page’s own colour (#285)', () => {
  const night = readDesign(lookDesign('night'));
  const bg = designColors(night).bg!.toLowerCase();
  assert.match(bg, /^#[0-9a-f]{6}$/);
  assert.equal(
    pageRootStyle(night),
    `color-scheme:dark;background-color:${bg}`
  );
});

test('a page colour the creator picked is the <html> colour', () => {
  assert.equal(
    pageRootStyle(readDesign({ colors: { bg: '#101418' } })),
    'color-scheme:dark;background-color:#101418'
  );
  assert.equal(
    pageRootStyle(readDesign({ colors: { bg: '#fdf6ec' } })),
    'color-scheme:light;background-color:#fdf6ec'
  );
});

test('a page that follows the device gets each version’s colour', () => {
  assert.match(
    pageRootStyle(readDesign(lookDesign('clean', 'auto'))),
    /^color-scheme:light dark;background-color:light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\)$/
  );
});

test('Levuche’s own pages stay light, and only colour codes go in', () => {
  assert.equal(pageRootStyle(readDesign({})), 'color-scheme:light');
  const style = pageRootStyle(
    readDesign({ colors: { bg: 'red;"><script>alert(1)</script>' } })
  );
  assert.doesNotMatch(style, /[<>"]|script/);
});
