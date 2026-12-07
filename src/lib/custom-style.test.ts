// Custom style (C19): CSS a creator writes for the whole site (the Design
// tab) or one section (its look). Saved as typed, drawn only when
// @levuche/ui finds nothing to change in it, scoped to the page or the
// section, and listed line by line for the editor, Publish and AI agents.
// Run with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SiteSnapshot } from './db.ts';

const ui = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { blockPanel, blockProblems, readyProps, settingsProblems } =
  await import('./blocks.ts');
const { cssScope, fitsStyle, styleProblems } =
  await import('./custom-style.ts');
const { designTheme, readDesign, withCustomCss, withLook } =
  await import('./design.ts');
const { designProblems, publishProblems } = await import('./publish.ts');

const SAFE = 'h2 { letter-spacing: -0.02em }\n.card { border-radius: 22px }';
const UNSAFE =
  'h2 { color: red }\nbody { background: url(https://x.example/a.png) }';

test('the section and site custom style fields are known by their kind', () => {
  const section = blockPanel('section-heading')?.look.find(
    (field) => field.name === 'customCss'
  );
  assert.ok(section, 'every section offers custom style in its look');
  assert.equal(cssScope(section), 'section');
  assert.equal(cssScope(ui.PAGE_CUSTOM_STYLE_SETTING), 'site');
  assert.equal(cssScope({ type: 'longText' }), undefined);
  assert.equal(cssScope({ type: 'text', kind: 'sectionCss' }), undefined);
});

test('a style draws only with nothing to change, and each line says what', () => {
  assert.equal(fitsStyle(SAFE, 'section'), true);
  assert.equal(fitsStyle(UNSAFE, 'section'), false);
  assert.equal(fitsStyle(7, 'section'), false);
  assert.deepEqual(styleProblems(SAFE, 'site'), []);
  assert.deepEqual(styleProblems('', 'site'), []);
  const lines = styleProblems(UNSAFE, 'site', 'Custom style');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^Custom style, line 2: /);
  // Many problems: the first few, and a count of the rest.
  const many = Array.from(
    { length: 8 },
    (_, i) => `.a${i} { background: url(x${i}) }`
  ).join('\n');
  const listed = styleProblems(many, 'site', 'Custom style', 5);
  assert.equal(listed.length, 6);
  assert.match(listed[5], /3 more things to change/);
});

test('a section draws its custom style only when it is safe', () => {
  const props = { title: 'About', customCss: SAFE };
  assert.equal(readyProps('section-heading', props).props.customCss, SAFE);
  assert.equal(
    readyProps('section-heading', { title: 'About', customCss: UNSAFE }).props
      .customCss,
    undefined
  );
  // Drawn: the section carries its scope, and the page's sheet scopes it.
  const { props: ready } = readyProps('section-heading', props);
  const html = renderToStaticMarkup(
    createElement(
      ui.CreatorTheme,
      { sectionCss: [ready.customCss] },
      createElement(ui.SectionHeading, ready as never)
    )
  );
  const key = ui.customStyleKey(SAFE);
  assert.match(html, new RegExp(`data-section-style="${key}"`));
  assert.match(html, new RegExp(`\\[data-section-style="${key}"\\]`));
  assert.doesNotMatch(html, /url\(/);
});

test('the editor and Publish list what to change in a section’s style', () => {
  const problems = blockProblems('section-heading', {
    title: 'About',
    customCss: UNSAFE,
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^Custom style \(advanced\), line 2: /);
  assert.deepEqual(
    blockProblems('section-heading', { title: 'About', customCss: SAFE }),
    []
  );
  // Too long says so once, not twice.
  const long = `h2 { color: red }${' '.repeat(2100)}`;
  const tooLong = blockProblems('section-heading', {
    title: 'About',
    customCss: long,
  });
  assert.equal(tooLong.length, 1);
  assert.match(tooLong[0], /2,000/);
});

test('an agent’s section settings with an unsafe style are refused by line', () => {
  const problems = settingsProblems('section-heading', { customCss: UNSAFE });
  assert.equal(problems.length, 1);
  assert.match(
    problems[0],
    /^“customCss” \(Custom style \(advanced\)\), line 2: /
  );
  assert.deepEqual(
    settingsProblems('section-heading', { customCss: SAFE }),
    []
  );
  assert.match(
    settingsProblems('section-heading', { customCss: 7 })[0],
    /has to be text/
  );
  for (const unsafe of [
    '@import "https://x.example/a.css";',
    'p { background: u\\72 l(x) }',
    '</style><script>alert(1)</script>',
    '.x { position: fixed }',
    '& ~ * { display: none }',
  ])
    assert.notDeepEqual(
      settingsProblems('section-heading', { customCss: unsafe }),
      [],
      unsafe
    );
});

test('the site’s style is kept as typed, across looks, and drawn only when safe', () => {
  assert.equal(readDesign({ customCss: SAFE }).customCss, SAFE);
  assert.equal(readDesign({ customCss: '   ' }).customCss, undefined);
  assert.equal(readDesign({ customCss: 7 }).customCss, undefined);
  assert.equal(
    readDesign({ customCss: 'a{}'.repeat(4000) }).customCss,
    undefined,
    'longer than ui takes'
  );
  // Kept as typed, so the Design tab can say what to change…
  assert.equal(readDesign({ customCss: UNSAFE }).customCss, UNSAFE);
  // …but the page draws none of it until it's right.
  assert.equal(
    designTheme(readDesign({ customCss: UNSAFE })).customCss,
    undefined
  );
  assert.equal(designTheme(readDesign({ customCss: SAFE })).customCss, SAFE);
  assert.equal(withLook(withCustomCss({}, SAFE), 'night').customCss, SAFE);
  assert.equal(withCustomCss({ customCss: SAFE }, '').customCss, undefined);

  const html = renderToStaticMarkup(
    createElement(
      ui.CreatorTheme,
      { theme: designTheme(readDesign({ customCss: SAFE })) },
      createElement('h2', null, 'Hi')
    )
  );
  const key = ui.customStyleKey(SAFE);
  assert.match(html, new RegExp(`data-site-style="${key}"`));
  assert.match(html, /letter-spacing/);
});

test('Publish waits for the site’s style to be fixed', () => {
  assert.deepEqual(designProblems(readDesign({ customCss: SAFE })), []);
  const problems = designProblems(readDesign({ customCss: UNSAFE }));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^Custom style \(advanced\), line 2: /);
  const fixes = publishProblems({
    theme: { customCss: UNSAFE },
    legal: {},
    pages: [
      {
        id: 'home',
        title: 'Home',
        slug: '',
        blocks: [
          {
            id: 'a',
            type: 'section-heading',
            props: { title: 'About', customCss: UNSAFE },
          },
        ],
      },
    ],
  } as unknown as SiteSnapshot);
  assert.deepEqual(
    fixes.map((fix) => fix.blockId),
    ['a', null]
  );
});
