// Free fonts on a page (app#1138): the families its design and sections
// name, and the page's limit. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { fontLimitProblem, pageCatalogueFonts, sectionCatalogueFonts } =
  await import('./page-fonts.ts');
const { FONT_CATALOGUE, MAX_CATALOGUE_FONTS } = await import('@levuche/ui');

test('a page uses the free fonts its design and sections name, each once', () => {
  assert.deepEqual(
    sectionCatalogueFonts({
      font: 'g:inter',
      headingFont: 'g:lora',
      title: 'g:not-a-font-setting',
    }),
    ['inter', 'lora']
  );
  // Device font lists and unknown families aren't free fonts.
  assert.deepEqual(
    sectionCatalogueFonts({ font: 'Georgia, serif', headingFont: 'g:nope' }),
    []
  );
  assert.deepEqual(sectionCatalogueFonts(null), []);
  assert.deepEqual(
    pageCatalogueFonts({ font: 'g:inter', headingFont: 'g:lora' }, [
      { props: { headingFont: 'g:lora' } },
      { props: { font: 'g:caveat' } },
      { props: {} },
    ]),
    ['inter', 'lora', 'caveat']
  );
});

test('a page takes up to its limit of free font families', () => {
  const ids = FONT_CATALOGUE.map((family) => family.id);
  assert.equal(fontLimitProblem(ids.slice(0, MAX_CATALOGUE_FONTS)), null);
  assert.match(
    fontLimitProblem(ids.slice(0, MAX_CATALOGUE_FONTS + 1)) ?? '',
    /up to 20 free font families, and this would make 21/
  );
});
