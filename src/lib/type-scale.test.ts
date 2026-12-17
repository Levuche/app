// The page's text styles and each section's own (app#1142): kept in the
// design, offered on sections, their fonts counted and their warnings.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { listFonts, typeScaleProblems, designTypeScale, TYPE_SCALE_SETTINGS } =
  await import('./type-scale.ts');
const {
  designCatalogueFonts,
  readDesign,
  withLook,
  withTypeScale,
  lookDesign,
} = await import('./design.ts');
const { sectionCatalogueFonts, pageTheme } = await import('./page-fonts.ts');
const { blockPanel, readyProps } = await import('./blocks.ts');
const { styleWarnings, typeScaleWarnings, hasStyleChecks } =
  await import('./style-checks.ts');

test('the design keeps its text styles, in range, and drops the rest', () => {
  const design = readDesign({
    look: 'clean',
    typeScale: {
      title: { family: 'g:inter', size: 60, weight: '800' },
      body: { lineHeight: 9 },
      heading: { size: 20 },
    },
  });
  assert.equal(design.typeScale?.title?.size, 60);
  assert.equal(design.typeScale?.title?.family, 'g:inter');
  assert.equal(
    (design.typeScale as Record<string, unknown>).heading,
    undefined
  );
  assert.equal(readDesign({ look: 'clean' }).typeScale, undefined);
});

test('withTypeScale merges by role, null takes one or all off', () => {
  let design = withTypeScale(lookDesign('clean'), {
    title: { size: 40 },
    body: { lineHeight: 1.5 },
  });
  design = withTypeScale(design, { body: null, small: { size: 12 } });
  assert.deepEqual(Object.keys(design.typeScale ?? {}).sort(), [
    'small',
    'title',
  ]);
  assert.equal(designTypeScale(design).body, null);
  assert.equal(withTypeScale(design, null).typeScale, undefined);
  assert.equal(
    'typeScale' in withTypeScale(design, { title: null, small: null }),
    false
  );
});

test('a new look keeps the text styles', () => {
  const design = withTypeScale(lookDesign('clean'), { title: { size: 40 } });
  assert.equal(withLook(design, 'bold').typeScale?.title?.size, 40);
});

test('the text styles’ free fonts load and count toward the page’s', () => {
  const design = withTypeScale(lookDesign('clean'), {
    title: { family: 'g:playfair-display' },
  });
  assert.ok(designCatalogueFonts(design).includes('playfair-display'));
  const theme = pageTheme(design, [
    {
      props: {
        textStyles: { detail: { family: 'g:lora' } },
        links: [{ titleStyle: { family: 'g:inter' } }],
      },
    },
  ]);
  assert.ok(theme.catalogueFonts?.includes('playfair-display'));
  assert.ok(theme.catalogueFonts?.includes('lora'));
  assert.ok(theme.catalogueFonts?.includes('inter'));
  assert.deepEqual(
    sectionCatalogueFonts({
      textStyles: { title: { family: 'g:lora' } },
      titleStyle: { family: 'g:inter' },
    }).sort(),
    ['inter', 'lora']
  );
  assert.deepEqual(sectionCatalogueFonts({ textStyles: { title: {} } }), []);
});

test('type_scale is checked as ui’s fields', () => {
  assert.deepEqual(typeScaleProblems({ title: { size: 40 } }), []);
  assert.deepEqual(typeScaleProblems({ title: null }), []);
  assert.equal(typeScaleProblems({ heading: { size: 40 } }).length, 1);
  assert.equal(typeScaleProblems({ title: { size: 400 } }).length, 1);
  assert.equal(typeScaleProblems({ title: { nope: 1 } }).length, 1);
  assert.equal(typeScaleProblems([]).length, 1);
  assert.deepEqual(
    TYPE_SCALE_SETTINGS.map((one) => one.name),
    ['title', 'subtitle', 'body', 'small', 'button']
  );
});

test('every section offers its own text styles, for the words it draws', () => {
  const panel = blockPanel('link-card');
  assert.ok(panel);
  const own = panel.look.find((one) => one.name === 'textStyles');
  assert.ok(own && own.type === 'group');
  assert.deepEqual(
    own.fields.map((one) => one.name),
    ['title', 'detail', 'price']
  );
  const shown = readyProps('link-card', {
    textStyles: { title: { role: 'body', weight: '800', size: 30 } },
  }).props.textStyles as Record<string, Record<string, unknown>>;
  assert.equal(shown.title.role, 'body');
  assert.equal(shown.title.size, 30);
});

test('hard-to-read text styles warn, on a section and on the page', () => {
  const design = lookDesign('clean');
  const props = { textStyles: { detail: { size: 10, weight: '100' } } };
  assert.ok(hasStyleChecks(props));
  const warnings = styleWarnings(props, design);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].setting, 'textStyles');
  assert.match(warnings[0].message, /^Lines under titles: /);
  assert.deepEqual(
    styleWarnings({ textStyles: { title: { size: 30 } } }, design),
    []
  );
  const page = withTypeScale(design, {
    small: { size: 9 },
    title: { color: '#ffffff' },
  });
  const notes = typeScaleWarnings(page);
  assert.deepEqual(notes.map((one) => one.setting).sort(), [
    'typeScale.small',
    'typeScale.title',
  ]);
  assert.deepEqual(typeScaleWarnings(design), []);
});

test('list_fonts filters by letters, kind, source and name', () => {
  const design = readDesign({ look: 'clean' });
  const all = listFonts(design);
  assert.ok(all.some((one) => one.from === 'device'));
  assert.ok(all.some((one) => one.from === 'free'));
  const hindi = listFonts(design, { script: 'devanagari' });
  assert.ok(hindi.length > 0);
  assert.ok(hindi.every((one) => one.letters?.includes('devanagari')));
  assert.ok(
    listFonts(design, { from: 'device' }).every((one) => one.from === 'device')
  );
  assert.ok(
    listFonts(design, { category: 'mono' }).every(
      (one) => one.category === 'mono'
    )
  );
  assert.deepEqual(listFonts(design, { search: 'zzzz' }), []);
});
