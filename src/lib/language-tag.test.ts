// The language a stored theme is drawn in, without the design's code. Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import '../test/load-ui.ts';
import { themeLanguage } from './language-tag.ts';

const { pageLanguage, readDesign } = await import('./design.ts');

test('it is the page’s own `lang`, whatever is stored', () => {
  for (const [language, drawn] of [
    ['hi', 'hi'],
    ['pt-BR', 'pt-BR'],
    [undefined, 'en'],
    ['', 'en'],
    ['Hindi, of course', 'en'],
    [42, 'en'],
  ]) {
    assert.equal(themeLanguage({ language }), drawn);
    assert.equal(pageLanguage(readDesign({ language })), drawn);
  }
});
