// Free fonts on a page (app#1138, app#1139): the families its design and sections
// name, and the page's limit. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  fontLimitProblem,
  pageCatalogueFonts,
  pageTheme,
  sectionCatalogueFonts,
} = await import('./page-fonts.ts');
const { designTheme, lookDesign } = await import('./design.ts');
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

test('a page loads the free fonts its sections name (app#1139)', () => {
  const design = { font: 'g:inter' };
  const theme = pageTheme(design, [
    { props: { headingFont: 'g:lora' } },
    { props: { title: 'Hi' } },
  ]);
  assert.deepEqual(theme.catalogueFonts, ['inter', 'lora']);
  assert.deepEqual(
    { ...theme, catalogueFonts: undefined },
    {
      ...designTheme(design),
      catalogueFonts: undefined,
    }
  );
  // A page with no free fonts draws exactly as before.
  const old = lookDesign('clean');
  const sections = [{ props: { headingFont: 'Georgia, serif' } }];
  assert.deepEqual(pageTheme(old, sections), designTheme(old));
  assert.equal('catalogueFonts' in pageTheme(old, sections), false);
});

test('a drawn page declares its free fonts and their stand-ins (app#1139)', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { CreatorTheme } = await import('@levuche/ui');
  const theme = pageTheme({ font: 'g:inter' }, [
    { props: { headingFont: 'g:lora' } },
  ]);
  const html = renderToStaticMarkup(
    createElement(CreatorTheme, { theme }, 'Hi')
  );
  for (const family of ['Inter', 'Lora']) {
    assert.ok(html.includes(`font-family:"${family}"`), family);
    assert.ok(
      html.includes(`font-family:"${family} Fallback"`),
      `${family} Fallback`
    );
  }
  assert.ok(html.includes('https://fonts.levuche.page/lora/'));
});

test('a page loads the free fonts its rich text words use (app#1151)', () => {
  const text = JSON.stringify({
    v: 1,
    blocks: [
      {
        type: 'paragraph',
        lines: [
          [
            {
              type: 'font',
              font: 'g:lora',
              children: [{ type: 'text', text: 'Lora' }],
            },
          ],
        ],
      },
    ],
  });
  assert.deepEqual(sectionCatalogueFonts({ text }), ['lora']);
  assert.deepEqual(
    sectionCatalogueFonts({ items: [{ question: 'Q', answer: text }] }),
    ['lora']
  );
  assert.deepEqual(sectionCatalogueFonts({ text: 'g:lora' }), []);
});
