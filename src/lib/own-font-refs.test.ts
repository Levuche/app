// How settings name one of the page's own uploaded fonts (own-font-refs.ts):
// a section's font as its list, a text style and rich text as "u:<name>".
// Run with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const {
  ownFontProblems,
  ownFontRef,
  ownFontStack,
  ownFontStackName,
  withOwnFontsNamed,
} = await import('./own-font-refs.ts');
const { settingsProblems, savedProps } = await import('./blocks.ts');
const { typeScaleProblems } = await import('./type-scale.ts');
const { SITE_FONTS, parseFontRef, textStyleCss } = await import('@levuche/ui');

const OWN = ['Stress Sans', 'Größe 字体'];
const rich = (font: string) =>
  JSON.stringify({
    v: 1,
    blocks: [
      {
        type: 'paragraph',
        lines: [
          [{ type: 'font', font, children: [{ type: 'text', text: 'Hi' }] }],
        ],
      },
    ],
  });
const isRef = (font: string) => Boolean(parseFontRef(font));

test('a section’s font names an uploaded font by its list, and only that list', () => {
  assert.equal(ownFontStackName(ownFontStack('Stress Sans')), 'Stress Sans');
  assert.equal(ownFontStackName(ownFontStack('Größe 字体')), 'Größe 字体');
  // A device font's list, a free font and anything typed aren't one.
  assert.equal(ownFontStackName(SITE_FONTS[0].stack), null);
  assert.equal(ownFontStackName('g:inter'), null);
  assert.equal(ownFontStackName("'Stress Sans'; color: red"), null);
  assert.equal(ownFontStackName("'Stress Sans', url(x)"), null);
  assert.equal(ownFontStackName(undefined), null);
  assert.equal(ownFontRef('Stress Sans'), 'u:Stress Sans');
});

test('a program can send an uploaded font by its name, and it’s saved the way each setting keeps it', () => {
  const sent = {
    font: 'Stress Sans',
    headingFont: 'u:Größe 字体',
    textStyles: {
      title: { family: 'Stress Sans', size: 30 },
      text: { family: 'g:inter' },
    },
    items: [{ titleStyle: { family: 'u:Stress Sans' } }],
    text: 'Stress Sans',
  };
  assert.deepEqual(withOwnFontsNamed(sent, OWN), {
    font: ownFontStack('Stress Sans'),
    headingFont: ownFontStack('Größe 字体'),
    textStyles: {
      title: { family: 'u:Stress Sans', size: 30 },
      text: { family: 'g:inter' },
    },
    items: [{ titleStyle: { family: 'u:Stress Sans' } }],
    // Words that happen to be a font's name stay words.
    text: 'Stress Sans',
  });
  // A name the page hasn't got is left as sent, for the checks to refuse.
  assert.deepEqual(withOwnFontsNamed({ font: 'Ghost' }, OWN), {
    font: 'Ghost',
  });
  assert.deepEqual(withOwnFontsNamed(sent, []), sent);
});

test('a font the page hasn’t got, and a font mark that names none, are problems', () => {
  assert.deepEqual(
    ownFontProblems(
      {
        font: ownFontStack('Stress Sans'),
        textStyles: { title: { family: 'u:Stress Sans' } },
        text: rich('u:Stress Sans'),
        more: rich('g:lora'),
      },
      OWN,
      isRef
    ),
    []
  );
  const problems = ownFontProblems(
    {
      font: ownFontStack('Ghost'),
      textStyles: { title: { family: 'u:Ghost' } },
      text: rich('u:Ghost'),
      more: rich('Stress Sans'),
    },
    OWN,
    isRef
  );
  assert.equal(problems.length, 4);
  for (const problem of problems.slice(0, 3)) {
    assert.match(problem, /“Ghost”, which isn’t one of this page’s own fonts/);
    assert.match(problem, /“Stress Sans”, “Größe 字体”/);
  }
  assert.match(problems[3], /“Stress Sans”, which isn’t a font reference/);
  assert.match(problems[3], /"u:Stress Sans"/);
  assert.match(
    ownFontProblems({ font: ownFontStack('Ghost') }, [], isRef)[0],
    /no fonts of its own yet/
  );
});

test('a section’s settings take an uploaded font, and the page draws it', () => {
  const props = {
    text: 'Hello',
    font: ownFontStack('Stress Sans'),
    headingFont: ownFontStack('Größe 字体'),
    textStyles: { text: { family: 'u:Stress Sans', weight: '700' } },
  };
  assert.deepEqual(settingsProblems('text-block', props), []);
  assert.deepEqual(savedProps('text-block', props), props);
  // Anything else typed as a font is still refused, with where to find one.
  const [problem] = settingsProblems('text-block', {
    font: 'Arial; } body { display: none',
  });
  assert.match(problem, /the name of one of the page’s own fonts/);
  // The page's own text styles are checked part by part: a bare name is
  // told how an uploaded font is named there.
  assert.deepEqual(
    typeScaleProblems({ title: { family: 'u:Stress Sans' } }),
    []
  );
  assert.match(
    typeScaleProblems({ title: { family: 'Stress Sans' } })[0],
    /"u:" and its name/
  );
  // ui draws the text style's font by its name, then the page's font.
  assert.deepEqual(textStyleCss({ family: 'u:Stress Sans' }), {
    fontFamily: "'Stress Sans', var(--site-font)",
  });
});
