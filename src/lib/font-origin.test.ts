// Where catalogue fonts load from (#1137). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { CATALOGUE_FONT_ORIGIN, catalogueFontUrl } =
  await import('./font-origin.ts');

test('catalogue fonts come from fonts.levuche.page over https', () => {
  assert.equal(CATALOGUE_FONT_ORIGIN, 'https://fonts.levuche.page');
  assert.equal(
    catalogueFontUrl('inter/inter-normal-100-900-latin.9acf41185d.woff2'),
    'https://fonts.levuche.page/inter/inter-normal-100-900-latin.9acf41185d.woff2'
  );
});

test('anything but a catalogue file name gives no address', () => {
  for (const file of [
    '',
    'inter.woff2',
    '../inter/x.woff2',
    'inter/../../x.woff2',
    'inter/x.ttf',
    'https://evil.example/x.woff2',
    '//evil.example/x.woff2',
    'Inter/X.woff2',
    'inter/x.woff2?y',
  ])
    assert.equal(catalogueFontUrl(file), null, file);
});
