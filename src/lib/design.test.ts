// The page's design (#3): reading a saved theme, and the changes the Design
// tab makes. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  accentMoved,
  hexCode,
  pageForPicked,
  pickedAccent,
  designColors,
  designFont,
  designScheme,
  designPageBackground,
  designTheme,
  glowCorner,
  hasOwnColors,
  lookDesign,
  mix,
  readDesign,
  sameDesign,
  readableOn,
  withAccent,
  withBackground,
  withRows,
  withMenu,
  designMenu,
  DESIGN_MENUS,
  designRows,
  withFont,
  withGlowCorner,
  withLook,
  withLookColors,
  withPageBackground,
  withScheme,
  designPicture,
  pictureCover,
  withPagePicture,
  withPictureCover,
  withPicturePosition,
  withPictureFade,
  withPictureBlur,
  pictureFade,
  pictureBlur,
  withBackgroundDrift,
  backgroundDrift,
  backgroundDriftSpeed,
  gradientAngle,
  withGradientAngle,
  gradientMoves,
  starsTwinkle,
  withGradientMove,
  withStarsTwinkle,
  designBodyFont,
  designCatalogueFonts,
  designFontChoices,
  isDesignFontValue,
  withFontPair,
  designHeadingFont,
  designTextSize,
  fontRoom,
  ownFontNames,
  pageFontPreloads,
  withBodyFont,
  withHeadingFont,
  withOwnFont,
  withoutOwnFont,
  withTextSize,
  designHeadingColor,
  designHighlightColor,
  designHighlightFont,
  headingColorProblem,
  highlightColorProblem,
  highlightShades,
  withHeadingColor,
  withHighlightColor,
  withHighlightFont,
  ACCENT_PRESETS,
  BACKGROUND_PRESETS,
  DESIGN_FONTS,
  DESIGN_SCHEMES,
  GRADIENT_ANGLES,
  PAGE_BACKGROUNDS,
  PICTURE_COVERS,
  PICTURE_FADES,
  PICTURE_BLURS,
  pageDirection,
  fontPairOf,
  withTypeScale,
  withLanguage,
  isLanguageTag,
  PAGE_LANGUAGE_CHOICES,
} = await import('./design.ts');
const { appUrl } = await import('./site.ts');
const { designProblems, publishProblems } = await import('./publish.ts');
const {
  contrastIssues,
  contrastRatio,
  pageBackgroundIssues,
  pageBackgroundProps,
  schemeTheme,
  FONT_CATALOGUE,
  MAX_FONT_FACES,
  SITE_FONTS,
  SITE_LOOK_NAMES,
  SITE_LOOKS,
  siteThemeAttributes,
  siteThemeStyle,
} = await import('@levuche/ui');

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

test('the same design matches however it was stored (#437)', () => {
  const saved = { look: 'night', colors: { bg: '#000', text: '#fff' } };
  assert.equal(
    sameDesign(saved, { colors: { text: '#fff', bg: '#000' }, look: 'night' }),
    true
  );
  // Whatever readDesign drops doesn't count; a real difference does.
  assert.equal(sameDesign(saved, { ...saved, extra: true }), true);
  assert.equal(sameDesign(saved, { ...saved, look: 'clean' }), false);
  assert.equal(sameDesign(null, {}), true);
});

test('a page that never picked a look draws as before', () => {
  assert.deepEqual(designTheme({}), {});
  assert.equal(designFont({}), undefined);
  assert.equal(hasOwnColors({}), false);
});

// Every section's look, set once for the page (#770).
const { designSectionDefaults, withPageSectionDefaults } =
  await import('./design.ts');

test('a page with no look for every section saves and draws as before (#770)', () => {
  const saved = readDesign({ look: 'clean', sectionDefaults: {} });
  assert.equal('sectionDefaults' in saved, false);
  assert.equal('sectionDefaults' in designTheme(saved), false);
  assert.deepEqual(designSectionDefaults(saved), {});
});

test('every section’s look is read, drawn, kept across looks and taken off (#770)', () => {
  const saved = readDesign({
    look: 'clean',
    sectionDefaults: { shadow: 'lg', badge: { tilt: 99 }, tone: 'band' },
  });
  assert.deepEqual(saved.sectionDefaults, { shadow: 'lg' });
  assert.deepEqual(designTheme(saved).sectionDefaults, { shadow: 'lg' });
  assert.deepEqual(withLook(saved, 'night').sectionDefaults, { shadow: 'lg' });
  assert.equal(withPageSectionDefaults(saved, {}).sectionDefaults, undefined);
  assert.deepEqual(
    withPageSectionDefaults(saved, { shadow: 'sm', surface: null })
      .sectionDefaults,
    { shadow: 'sm' }
  );
});

test('a colour half typed in every section’s look stays until it’s saved (#770)', () => {
  const typing = withPageSectionDefaults(
    {},
    { buttonStyle: { fill: '#1a7' }, badge: {}, shadow: '' },
    { typing: true }
  );
  assert.deepEqual(typing.sectionDefaults, { buttonStyle: { fill: '#1a7' } });
  assert.deepEqual(
    readDesign(
      withPageSectionDefaults(
        {},
        { buttonStyle: { fill: 'nope' } },
        { typing: true }
      )
    ),
    {}
  );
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
  assert.equal(designFont(bold), 'heavy-plain');
  const book = withFont(bold, 'book');
  assert.equal(designFont(book), 'book');
  // Drawn with Book for headings too, not the look's heavy font.
  assert.equal(designTheme(book).displayFont, designTheme(book).font);
});

test('a pair puts its display font on headings over plain words', () => {
  const pair = withFont(lookDesign('clean'), 'book-plain');
  assert.equal(designFont(pair), 'book-plain');
  const theme = designTheme(pair);
  assert.equal(theme.font, designTheme(lookDesign('clean')).font);
  assert.equal(theme.displayFont, designTheme(lookDesign('paper')).font);
  // Back to one font for everything.
  const plain = withFont(pair, 'plain');
  assert.equal(designFont(plain), 'plain');
  assert.equal(designTheme(plain).displayFont, theme.font);
  // Every choice reads back as itself.
  for (const one of DESIGN_FONTS)
    assert.equal(designFont(withFont({}, one.id)), one.id, one.id);
  assert.equal(withFont(pair, 'comic'), pair);
});

test('colours mix and pick readable words', () => {
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(mix('#ff0000', '#ff0000', 0.3), '#ff0000');
  assert.equal(readableOn('#000000'), '#ffffff');
  assert.equal(readableOn('#ffff00'), '#111111');
});

test('a saved page background keeps only what can be drawn', () => {
  assert.deepEqual(readDesign({ background: { type: 'glow' } }), {
    background: { type: 'glow', corner: 'top', color: 'accent', strength: 24 },
  });
  assert.deepEqual(
    readDesign({
      background: { type: 'glow', corner: 'middle', strength: 99 },
    }).background,
    { type: 'glow', corner: 'top', color: 'accent', strength: 40 }
  );
  // A picture on https, or uploaded here, with its cover and position.
  assert.deepEqual(
    readDesign({ background: { type: 'image', src: 'https://x.test/a.png' } }),
    {
      background: {
        type: 'image',
        src: 'https://x.test/a.png',
        position: 'center',
        dim: 80,
      },
    }
  );
  for (const src of [
    'http://x.test/a.png',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    '/files/x',
    42,
  ])
    assert.deepEqual(readDesign({ background: { type: 'image', src } }), {});
  assert.deepEqual(readDesign({ background: { type: 'video' } }), {});
  assert.deepEqual(readDesign({ background: 'url(x)' }), {});
  assert.deepEqual(
    readDesign({ background: { type: 'pattern', pattern: 'smoke' } }),
    {}
  );
});

test('every background reads well on every look', () => {
  for (const name of SITE_LOOK_NAMES) {
    for (const one of PAGE_BACKGROUNDS) {
      const design = withPageBackground(lookDesign(name), one.id);
      assert.equal(designPageBackground(design), one.id, `${name} ${one.id}`);
      assert.deepEqual(
        pageBackgroundIssues(designTheme(design)),
        [],
        `${name} ${one.id}`
      );
      assert.deepEqual(designProblems(design), [], `${name} ${one.id}`);
      // It's saved as readDesign reads it back.
      assert.equal(
        designPageBackground(readDesign(JSON.parse(JSON.stringify(design)))),
        one.id
      );
    }
  }
});

test('plain takes the background away', () => {
  const glow = withPageBackground(lookDesign('clean'), 'glow');
  assert.equal(glow.background?.type, 'glow');
  const plain = withPageBackground(glow, 'plain');
  assert.equal('background' in plain, false);
  assert.equal(designPageBackground(plain), 'plain');
});

test('a glow keeps its corner, and the background follows a new look', () => {
  const glow = withGlowCorner(
    withPageBackground(lookDesign('clean'), 'glow'),
    'top-right'
  );
  assert.equal(glowCorner(glow), 'top-right');
  assert.equal(glowCorner(withPageBackground(glow, 'glow')), 'top-right');
  assert.equal(glowCorner(withPageBackground(glow, 'dots')), undefined);
  // Away to dots and back, the editor hands back the corner it kept.
  const dots = withPageBackground(glow, 'dots', 'top-right');
  assert.notEqual(dots.background?.type, 'glow');
  assert.equal(glowCorner(withPageBackground(dots, 'glow')), 'top');
  assert.equal(
    glowCorner(withPageBackground(dots, 'glow', 'top-right')),
    'top-right'
  );
  // The glow's own corner wins over a kept one.
  assert.equal(
    glowCorner(withPageBackground(glow, 'glow', 'top-left')),
    'top-right'
  );
  const night = withLook(glow, 'night');
  assert.equal(night.look, 'night');
  assert.equal(glowCorner(night), 'top-right');
  assert.equal(
    designPageBackground(withLook(lookDesign('clean'), 'night')),
    'plain'
  );
});

test('a strong glow is made fainter when the colours change', () => {
  const design = {
    ...lookDesign('clean'),
    background: { type: 'glow' as const, strength: 40 },
  };
  const tooStrong = {
    ...design,
    colors: { ...design.colors, accent: '#000000' },
  };
  assert.notDeepEqual(pageBackgroundIssues(designTheme(tooStrong)), []);
  const black = withAccent(design, '#000000');
  assert.equal(black.background?.type, 'glow');
  assert.ok(
    black.background?.type === 'glow' && (black.background.strength ?? 0) < 40
  );
  assert.deepEqual(pageBackgroundIssues(designTheme(black)), []);
  const fainter = withBackground(black, '#eeeeee');
  assert.deepEqual(pageBackgroundIssues(designTheme(fainter)), []);
});

test('a saved theme that follows the device keeps both versions', () => {
  assert.deepEqual(
    readDesign({
      look: 'clean',
      scheme: 'auto',
      colors: { bg: '#ffffff' },
      darkColors: { bg: '#0b1120', accent: 'url(x)' },
    }),
    {
      look: 'clean',
      scheme: 'auto',
      colors: { bg: '#ffffff' },
      darkColors: { bg: '#0b1120' },
    }
  );
  // Only such a page has a dark version.
  assert.deepEqual(
    readDesign({ scheme: 'dark', darkColors: { bg: '#000000' } }),
    { scheme: 'dark' }
  );
});

test('every look is readable light, dark or following the device', () => {
  for (const name of SITE_LOOK_NAMES) {
    for (const { id } of DESIGN_SCHEMES) {
      const design = withScheme(lookDesign(name), id);
      assert.equal(designScheme(design), id, `${name} ${id}`);
      assert.deepEqual(designProblems(design), [], `${name} ${id}`);
      for (const one of PAGE_BACKGROUNDS) {
        assert.deepEqual(
          designProblems(withPageBackground(design, one.id)),
          [],
          `${name} ${id} ${one.id}`
        );
      }
    }
  }
});

test('light or dark takes the look’s own version of its colours', () => {
  const dark = withScheme(lookDesign('clean'), 'dark');
  assert.equal(dark.look, 'clean');
  assert.deepEqual(dark.colors, SITE_LOOKS.clean.versions.dark);
  assert.equal(hasOwnColors(dark), false);
  const auto = withScheme(dark, 'auto');
  const theme = designTheme(auto);
  assert.equal(theme.scheme, 'auto');
  assert.deepEqual(theme.colors, SITE_LOOKS.clean.versions.light);
  assert.deepEqual(theme.darkColors, SITE_LOOKS.clean.versions.dark);
  // Light and dark pages draw no second version.
  assert.equal(designTheme(dark).darkColors, undefined);
  // A page with no look follows the device in @levuche/ui's own colours.
  assert.deepEqual(designTheme(withScheme({}, 'auto')), { scheme: 'auto' });
});

test('the creator’s own buttons colour goes with them to light or dark', () => {
  const red = withAccent(lookDesign('clean'), '#dc2626');
  for (const scheme of ['dark', 'auto'] as const) {
    const next = withScheme(red, scheme);
    for (const version of ['light', 'dark'] as const) {
      if (scheme === 'dark' && version === 'light') continue;
      const accent = designColors(next, version).accent ?? '';
      // Moved only as far as it needs to be read.
      assert.ok(accent.startsWith('#'), `${scheme} ${version}`);
      assert.notEqual(
        accent,
        SITE_LOOKS.clean.versions[version].accent,
        `${scheme} ${version}`
      );
    }
    assert.deepEqual(contrastIssues(designTheme(next)), [], scheme);
  }
});

test('each version of a page that follows the device is changed alone', () => {
  const auto = withScheme(lookDesign('soft'), 'auto');
  const darkBg = withBackground(auto, '#101828', 'dark');
  assert.equal(darkBg.scheme, 'auto');
  assert.equal(designColors(darkBg, 'dark').bg, '#101828');
  assert.deepEqual(darkBg.colors, auto.colors);
  const lightAccent = withAccent(darkBg, '#0f766e', 'light');
  assert.equal(designColors(lightAccent, 'light').accent, '#0f766e');
  assert.equal(
    designColors(lightAccent, 'dark').accent,
    designColors(darkBg, 'dark').accent
  );
  assert.equal(hasOwnColors(lightAccent), true);
  assert.deepEqual(contrastIssues(designTheme(lightAccent)), []);
  // The look's colours come back in both versions.
  const back = withLookColors(lightAccent);
  assert.equal(back.scheme, 'auto');
  assert.equal(hasOwnColors(back), false);
  // Each version alone is what the editor previews.
  assert.equal(schemeTheme(designTheme(darkBg), 'dark').colors?.bg, '#101828');
  // Another look keeps following the device.
  assert.equal(withLook(lightAccent, 'night').scheme, 'auto');
  assert.equal(withLook(lookDesign('clean'), 'night').scheme, 'dark');
});

test('a dark page colour in the light version is checked as it is', () => {
  const auto = withScheme(lookDesign('clean'), 'auto');
  const odd = withBackground(auto, '#000000', 'light');
  assert.equal(odd.scheme, 'auto');
  assert.deepEqual(contrastIssues(designTheme(odd)), []);
});

test('a picture of the creator’s own goes behind the page (#3)', () => {
  const src = `${appUrl}/files/0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10`;
  const withPicture = withPagePicture(lookDesign('clean'), src);
  assert.equal(designPageBackground(withPicture), 'picture');
  assert.equal(designPicture(withPicture)?.src, src);
  assert.equal(designPicture(withPicture)?.position, 'center');
  // The lightest cover words can still be read on, and it's saved as such.
  assert.equal(pictureCover(withPicture), 'light');
  assert.deepEqual(readDesign(withPicture), withPicture);
  // Anything but a picture address changes nothing.
  assert.equal(
    withPagePicture(lookDesign('clean'), 'javascript:x').background,
    undefined
  );
  // Cover and position stay with a new picture.
  const strong = withPicturePosition(
    withPictureCover(withPicture, 'strong'),
    'top'
  );
  assert.equal(designPicture(strong)?.dim, 94);
  assert.equal(pictureCover(strong), 'strong');
  const next = withPagePicture(strong, 'https://x.test/b.png');
  assert.equal(designPicture(next)?.dim, 94);
  assert.equal(designPicture(next)?.position, 'top');
  // Back from another background, with the cover and position it had.
  const dots = withPageBackground(strong, 'dots');
  const back = withPagePicture(dots, src, designPicture(strong));
  assert.equal(designPicture(back)?.dim, 94);
  assert.equal(designPicture(back)?.position, 'top');
  // Another background and back to plain take it away.
  assert.equal(withPageBackground(strong, 'plain').background, undefined);
  assert.equal(
    designPageBackground(withPageBackground(strong, 'dots')),
    'dots'
  );
});

test('a picture’s cover can fade from one side, and the picture soften (#997)', () => {
  const src = `${appUrl}/files/0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10`;
  const plain = withPagePicture(lookDesign('clean'), src);
  assert.equal(pictureFade(plain), 'none');
  assert.equal(pictureBlur(plain), 'sharp');
  assert.equal(pictureFade(lookDesign('clean')), undefined);

  const faded = withPictureFade(plain, 'bottom');
  assert.equal(designPicture(faded)?.fade, 'bottom');
  assert.equal(designPicture(faded)?.fadeStrength, 100);
  assert.equal(pictureFade(faded), 'bottom');
  // The cover away from that side stays as readable as before.
  assert.ok(
    (designPicture(faded)?.dim ?? 0) >= (designPicture(plain)?.dim ?? 0)
  );
  assert.equal(designPicture(withPictureFade(faded, 'none'))?.fade, undefined);

  const soft = withPictureBlur(faded, 'soft');
  assert.equal(designPicture(soft)?.blur, 6);
  assert.equal(pictureBlur(soft), 'soft');
  assert.equal(designPicture(withPictureBlur(soft, 'sharp'))?.blur, undefined);
  assert.deepEqual(readDesign(soft), soft);

  // Cover, position, fade and blur all stay with a new picture.
  const kept = withPagePicture(
    withPicturePosition(withPictureCover(soft, 'strong'), 'top'),
    'https://x.test/b.png'
  );
  assert.equal(designPicture(kept)?.fade, 'bottom');
  assert.equal(designPicture(kept)?.blur, 6);
  assert.equal(designPicture(kept)?.dim, 94);
  // Nothing changes without a picture, or for a choice that isn't one.
  const none = lookDesign('clean');
  assert.equal(withPictureFade(none, 'top'), none);
  assert.equal(withPictureBlur(none, 'soft'), none);
});

test('a faded or softened picture can be read on every look', () => {
  for (const look of SITE_LOOK_NAMES) {
    for (const scheme of ['light', 'dark', 'auto'] as const) {
      const design = withPagePicture(
        withScheme(lookDesign(look), scheme),
        'https://x.test/a.png'
      );
      for (const fade of PICTURE_FADES)
        for (const blur of PICTURE_BLURS) {
          const at = `${look} ${scheme} ${fade.id} ${blur.id}`;
          const next = withPictureBlur(
            withPictureFade(design, fade.id),
            blur.id
          );
          assert.deepEqual(designProblems(next), [], at);
          assert.equal(pictureFade(next), fade.id, at);
          assert.equal(pictureBlur(next), blur.id, at);
        }
    }
  }
});

test('grain, and a slow drift for glow, dots, grid and grain (app#999)', () => {
  const grain = withPageBackground(lookDesign('clean'), 'grain');
  assert.equal(designPageBackground(grain), 'grain');
  assert.equal(backgroundDrift(grain), 'none');
  assert.equal(backgroundDriftSpeed(grain), undefined);

  const up = withBackgroundDrift(grain, 'up');
  assert.equal(backgroundDrift(up), 'up');
  assert.equal(backgroundDriftSpeed(up), 'slow');
  assert.equal(readDesign(up).background?.type, 'pattern');
  assert.equal(backgroundDrift(readDesign(up)), 'up');
  const slowest = withBackgroundDrift(up, 'end', 'slowest');
  assert.equal(backgroundDrift(slowest), 'end');
  assert.equal(backgroundDriftSpeed(slowest), 'slowest');
  // Another way keeps the speed; still takes both away.
  assert.equal(
    backgroundDriftSpeed(withBackgroundDrift(slowest, 'down')),
    'slowest'
  );
  const still = withBackgroundDrift(slowest, 'none');
  assert.equal(backgroundDrift(still), 'none');
  assert.deepEqual(still.background, grain.background);

  for (const id of ['glow', 'dots', 'grid'] as const)
    assert.equal(
      backgroundDrift(withBackgroundDrift(withPageBackground(grain, id), 'up')),
      'up',
      id
    );
  // Plain, stars, a gradient or a picture don't drift.
  for (const id of ['plain', 'stars', 'gradient'] as const) {
    const design = withPageBackground(grain, id);
    assert.equal(backgroundDrift(design), undefined, id);
    assert.equal(withBackgroundDrift(design, 'up'), design, id);
  }
});

test('a picture can be read on every look, light, dark or the device', () => {
  for (const look of SITE_LOOK_NAMES) {
    for (const scheme of ['light', 'dark', 'auto'] as const) {
      const design = withPagePicture(
        withScheme(lookDesign(look), scheme),
        'https://x.test/a.png'
      );
      for (const cover of PICTURE_COVERS) {
        const covered = withPictureCover(design, cover.id);
        const at = `${look} ${scheme} ${cover.id}`;
        assert.deepEqual(designProblems(covered), [], at);
        assert.ok((designPicture(covered)?.dim ?? 0) >= cover.dim, at);
        assert.equal(pictureCover(covered), cover.id, at);
      }
    }
  }
});

test('two colours run from the page colour into the buttons’ colour (#3)', () => {
  for (const name of SITE_LOOK_NAMES) {
    for (const scheme of ['light', 'dark', 'auto'] as const) {
      const at = `${name} ${scheme}`;
      const design = withPageBackground(
        withScheme(lookDesign(name), scheme),
        'gradient'
      );
      const background = design.background as {
        stops: string[];
        strength: number;
      };
      assert.deepEqual(background.stops, ['bg', 'accent'], at);
      // As strong as words allow, never stronger.
      assert.ok(background.strength < 100, at);
      assert.deepEqual(designProblems(design), [], at);
      for (const one of GRADIENT_ANGLES) {
        const turned = withGradientAngle(design, one.angle);
        assert.equal(gradientAngle(turned), one.angle, at);
        assert.deepEqual(designProblems(turned), [], at);
      }
    }
  }
  // A fade has no direction to pick.
  const fade = withPageBackground(lookDesign('clean'), 'fade');
  assert.equal(gradientAngle(fade), undefined);
  assert.equal(withGradientAngle(fade, 90), fade);
});

test('a two-colour gradient can drift across once, kept through a save (#3)', () => {
  const still = withPageBackground(lookDesign('night'), 'gradient');
  assert.equal(gradientMoves(still), false);
  const moving = withGradientMove(still, true);
  assert.equal(gradientMoves(moving), true);
  assert.equal(gradientAngle(moving), gradientAngle(still));
  assert.deepEqual(designProblems(moving), []);
  // Saved and read back, then drawn by ui with its drift.
  const read = readDesign(JSON.parse(JSON.stringify(moving)));
  assert.equal(gradientMoves(read), true);
  const drawn = pageBackgroundProps(designTheme(read).background);
  assert.equal(drawn['data-page-background-move'], 'true');
  // Turning it off brings back the still gradient, and turning keeps it.
  assert.deepEqual(withGradientMove(moving, false), still);
  assert.equal(gradientMoves(withGradientAngle(moving, 90)), true);
  // Anything but a gradient has nothing to drift.
  const fade = withPageBackground(lookDesign('clean'), 'fade');
  assert.equal(gradientMoves(fade), undefined);
  assert.equal(withGradientMove(fade, true), fade);
});

test('stars twinkle as the page opens by default, kept through a save (#3)', () => {
  for (const look of ['clean', 'night'] as const) {
    const stars = withPageBackground(lookDesign(look), 'stars');
    assert.equal(designPageBackground(stars), 'stars');
    assert.equal(starsTwinkle(stars), true);
    assert.deepEqual(designProblems(stars), []);
    // Saved and read back, then drawn by ui with its twinkle.
    const read = readDesign(JSON.parse(JSON.stringify(stars)));
    assert.equal(starsTwinkle(read), true);
    const drawn = pageBackgroundProps(designTheme(read).background);
    assert.equal(drawn['data-page-pattern'], 'stars');
    assert.equal(drawn['data-page-background-move'], 'true');
    // Still stars stay still once saved.
    const still = withStarsTwinkle(stars, false);
    const kept = readDesign(JSON.parse(JSON.stringify(still)));
    assert.equal(starsTwinkle(kept), false);
    assert.equal(
      pageBackgroundProps(designTheme(kept).background)[
        'data-page-background-move'
      ],
      undefined
    );
  }
  // Anything but stars has nothing to twinkle.
  const dots = withPageBackground(lookDesign('clean'), 'dots');
  assert.equal(starsTwinkle(dots), undefined);
  assert.equal(withStarsTwinkle(dots, true), dots);
});

test('a gradient grows stronger again when the colours allow it', () => {
  const dark = withAccent(
    withPageBackground(lookDesign('clean'), 'gradient'),
    '#111827'
  );
  const soft = (dark.background as { strength: number }).strength;
  // A pale buttons' colour can show more of itself behind dark words.
  const pale = withAccent(dark, '#fde68a');
  const strength = (pale.background as { strength: number }).strength;
  assert.ok(strength > soft, `${strength} > ${soft}`);
  assert.deepEqual(designProblems(pale), []);
});

test('each ready colour reads well where it is offered', () => {
  // Accents as buttons against the page (3:1), for light and dark pages.
  for (const [version, bg] of [
    ['light', '#ffffff'],
    ['dark', '#0f1020'],
  ] as const)
    for (const { name, hex } of ACCENT_PRESETS[version]) {
      assert.ok((contrastRatio(hex, bg) ?? 0) >= 3, `${version} ${name}`);
      // A tap keeps the colour as it is: nothing needs moving to read.
      const picked = withAccent(withBackground(lookDesign('clean'), bg), hex);
      assert.equal(designColors(picked).accent, hex, `${version} ${name}`);
    }
  // Page colours are four light ones, then four dark ones.
  assert.deepEqual(
    BACKGROUND_PRESETS.map(({ hex }) => readableOn(hex) === '#ffffff'),
    [false, false, false, false, true, true, true, true]
  );
  const names = BACKGROUND_PRESETS.map(({ name }) => name);
  assert.equal(new Set(names).size, names.length);
});

test('the buttons colour picked is kept, with the shades the page uses (#247)', () => {
  const yellow = withAccent(lookDesign('clean'), '#FDE047');
  assert.equal(pickedAccent(yellow), '#fde047');
  // On white it's shown darker, for buttons and for links.
  const moved = accentMoved(yellow);
  assert.equal(moved?.way, 'darker');
  assert.match(moved?.buttons ?? '', /^#[0-9a-f]{6}$/);
  assert.notEqual(moved?.buttons, '#fde047');
  assert.equal(designColors(yellow).accent, moved?.buttons);
  assert.equal(designColors(yellow).link, moved?.links);
  assert.deepEqual(contrastIssues(designTheme(yellow)), []);
  // The theme the page draws doesn't carry it.
  assert.equal('picked' in designTheme(yellow), false);
  // A colour that stands out as it is isn't moved.
  assert.equal(accentMoved(withAccent(lookDesign('clean'), '#2563eb')), null);
  // A design saved before #247 doesn't know what was picked.
  assert.equal(accentMoved(lookDesign('clean')), null);
});

test('a page colour that shows the pick as it is can be offered (#247)', () => {
  const yellow = withAccent(lookDesign('clean'), '#fde047');
  const page = pageForPicked(yellow);
  assert.ok(page);
  assert.equal(readableOn(page.hex), '#ffffff', 'a dark page');
  const dark = withBackground(yellow, page.hex);
  assert.equal(designColors(dark).accent, '#fde047');
  assert.equal(accentMoved(dark), null);
  assert.equal(pageForPicked(dark), null);
  assert.deepEqual(contrastIssues(designTheme(dark)), []);
  // Back on white, the pick is fitted again, not the shade from before.
  const white = withBackground(dark, '#ffffff');
  assert.equal(pickedAccent(white), '#fde047');
  assert.equal(accentMoved(white)?.way, 'darker');
  // A dark colour on a dark page is shown lighter, and a light page offered.
  const ink = withAccent(
    withBackground(lookDesign('clean'), '#0f1020'),
    '#1e3a8a'
  );
  assert.equal(accentMoved(ink)?.way, 'lighter');
  const light = pageForPicked(ink);
  assert.ok(light);
  assert.equal(designColors(withBackground(ink, light.hex)).accent, '#1e3a8a');
});

test('the pick follows light, dark and both, and goes with the look’s colours (#247)', () => {
  const yellow = withAccent(lookDesign('clean'), '#fde047');
  const auto = withScheme(yellow, 'auto');
  assert.equal(pickedAccent(auto, 'light'), '#fde047');
  assert.equal(pickedAccent(auto, 'dark'), '#fde047');
  assert.equal(accentMoved(auto, 'light')?.way, 'darker');
  // Each version keeps its own.
  const twoPicks = withAccent(auto, '#2563eb', 'light');
  assert.equal(pickedAccent(twoPicks, 'light'), '#2563eb');
  assert.equal(pickedAccent(twoPicks, 'dark'), '#fde047');
  // Back to one version: only the light key stays.
  const one = withScheme(twoPicks, 'light');
  assert.deepEqual(one.picked, { light: '#2563eb' });
  // The look's colours, or another look, forget it.
  assert.equal(withLookColors(yellow).picked, undefined);
  assert.equal(withLook(yellow, 'soft').picked, undefined);
});

test('a saved pick is read as plain colour codes only (#247)', () => {
  assert.deepEqual(readDesign({ picked: { light: '#FDE047' } }), {
    picked: { light: '#fde047' },
  });
  // A dark pick only on a page with two versions.
  assert.deepEqual(readDesign({ picked: { dark: '#fde047' } }), {});
  assert.deepEqual(
    readDesign({ scheme: 'auto', picked: { light: '#fff', dark: '#000000' } })
      .picked,
    { light: '#ffffff', dark: '#000000' }
  );
  assert.deepEqual(readDesign({ picked: { light: 'url(x)' } }), {});
  assert.deepEqual(readDesign({ picked: '#fde047' }), {});
});

test('a typed colour code is read with or without #, short or long (#247)', () => {
  assert.equal(hexCode('#FDE047'), '#fde047');
  assert.equal(hexCode(' fde047 '), '#fde047');
  assert.equal(hexCode('#fe4'), '#ffee44');
  assert.equal(hexCode('abc'), '#aabbcc');
  for (const bad of ['', '#', '#fde04', 'yellow', '#fde0477', 'rgb(1,2,3)'])
    assert.equal(hexCode(bad), null, bad);
});

/* Type on the page (C11): heading and body fonts, text size, own fonts. */

const fontAt = (id: string, ending = 'woff2') =>
  `${appUrl}/fonts/${id}.${ending}`;
const INTER = {
  family: 'Inter',
  src: fontAt('11111111-1111-4111-8111-111111111111'),
  format: 'woff2' as const,
  weight: 100,
  weightTo: 900,
  style: 'normal' as const,
};
const INTER_ITALIC = {
  ...INTER,
  src: fontAt('22222222-2222-4222-8222-222222222222'),
  style: 'italic' as const,
};
const listed = (id: string) => SITE_FONTS.find((one) => one.id === id)!.stack;

test('a design saved before C11 reads and draws exactly as before', () => {
  for (const look of SITE_LOOK_NAMES) {
    for (const font of DESIGN_FONTS) {
      // As the Design tab saved a font before C11: no heading font, no size.
      const saved = JSON.parse(
        JSON.stringify({
          ...withAccent(lookDesign(look), '#ff0000'),
          font: font.font,
          displayFont: font.display ?? font.font,
        })
      );
      const read = readDesign(saved);
      for (const key of ['headingFont', 'textSize', 'fonts'])
        assert.equal(key in read, false, `${look} ${font.id} ${key}`);
      const theme = designTheme(read);
      assert.equal(
        (siteThemeStyle(theme) as Record<string, string>)[
          '--site-heading-font'
        ],
        undefined
      );
      assert.equal('data-text-size' in siteThemeAttributes(theme), false);
      assert.deepEqual(pageFontPreloads(read), []);
    }
  }
  assert.deepEqual(readDesign({ font: listed('book') }), {
    font: listed('book'),
  });
});

test('headings and words take fonts of their own', () => {
  let design = lookDesign('clean');
  assert.equal(designBodyFont(design), 'plain');
  assert.equal(designHeadingFont(design), null);
  design = withHeadingFont(withBodyFont(design, 'humanist'), 'slab');
  assert.equal(designBodyFont(design), 'humanist');
  assert.equal(designHeadingFont(design), 'slab');
  const theme = designTheme(readDesign(design));
  assert.equal(theme.font, listed('humanist'));
  assert.equal(theme.headingFont, listed('slab'));
  // Words set apart go with the headings.
  assert.equal(theme.displayFont, listed('slab'));
  // Another font for words keeps the headings' own.
  assert.equal(designHeadingFont(withBodyFont(design, 'book')), 'slab');
  // Back to one font for everything.
  const same = withHeadingFont(design, null);
  assert.equal(designHeadingFont(same), null);
  assert.equal(same.displayFont, listed('humanist'));
  // An unknown font changes nothing.
  assert.equal(withBodyFont(design, 'comic'), design);
  assert.equal(withHeadingFont(design, 'comic'), design);
  // Device fonts, then every family of the free catalogue (app#1138).
  assert.equal(
    designFontChoices({}).length,
    SITE_FONTS.length + FONT_CATALOGUE.length
  );
});

test('a page starts its free fonts with its first answer (app#1139)', () => {
  const free = withFontPair({}, { heading: 'playfair-display', text: 'inter' });
  const preloads = pageFontPreloads(readDesign(free));
  assert.equal(preloads.length, 2);
  assert.match(
    preloads[0]!.href,
    /^https:\/\/fonts\.levuche\.page\/inter\/inter-normal-[\d-]+-latin\.[0-9a-f]+\.woff2$/
  );
  assert.match(
    preloads[1]!.href,
    /\/playfair-display\/playfair-display-normal-/
  );
  // An uploaded font comes first, and two files is the most.
  const mixed = withHeadingFont(
    withBodyFont(withOwnFont(free, INTER), 'Inter'),
    'g:playfair-display'
  );
  const both = pageFontPreloads(readDesign(mixed));
  assert.deepEqual(both[0], { href: INTER.src, type: 'font/woff2' });
  assert.match(both[1]!.href, /\/playfair-display\//);
  assert.equal(both.length, 2);
});

test('a design takes free fonts as references (app#1138)', () => {
  // A catalogue family is saved as its reference, and read back as the
  // same choice.
  let design = withBodyFont(lookDesign('clean'), 'g:inter');
  assert.equal(design.font, 'g:inter');
  assert.equal(designBodyFont(design), 'g:inter');
  design = withHeadingFont(design, 'g:playfair-display');
  assert.equal(design.headingFont, 'g:playfair-display');
  assert.equal(design.displayFont, 'g:playfair-display');
  assert.equal(designHeadingFont(design), 'g:playfair-display');
  design = withHighlightFont(design, 'g:caveat');
  assert.equal(designHighlightFont(design), 'g:caveat');
  assert.deepEqual(designCatalogueFonts(design), [
    'inter',
    'playfair-display',
    'caveat',
  ]);
  // A family that doesn't exist changes nothing.
  assert.equal(withBodyFont(design, 'g:no-such-font'), design);
  // The page draws the family by name, with fallbacks of its kind.
  const style = siteThemeStyle(design) as Record<string, string>;
  assert.match(style['--site-font'] ?? '', /^'Inter', /);
  assert.match(
    style['--site-heading-font'] ?? '',
    /^'Playfair Display', .*serif/
  );
  // Saved and read again, the references stay; unknown ones are dropped.
  const read = readDesign({
    ...design,
    font: 'g:inter',
    highlightFont: 'g:no-such-font',
  });
  assert.equal(read.font, 'g:inter');
  assert.equal(read.headingFont, 'g:playfair-display');
  assert.equal(read.highlightFont, undefined);
  // Font lists saved before references read as before.
  assert.equal(isDesignFontValue("'Sora', sans-serif"), true);
  assert.equal(isDesignFontValue('u:brand'), false);
  assert.equal(isDesignFontValue('x:inter'), false);
  assert.equal(isDesignFontValue('<b>'), false);
});

test('a ready-made pair sets headings and words at once (app#1138)', () => {
  const design = withFontPair(lookDesign('clean'), {
    heading: 'playfair-display',
    text: 'montserrat',
  });
  assert.equal(designHeadingFont(design), 'g:playfair-display');
  assert.equal(designBodyFont(design), 'g:montserrat');
  // A pair with a family that doesn't exist changes nothing.
  const same = lookDesign('clean');
  assert.equal(withFontPair(same, { heading: 'nope', text: 'inter' }), same);
});

test('words set apart take a font and a colour of their own', () => {
  let design = withHeadingFont(lookDesign('clean'), 'slab');
  assert.equal(designHighlightFont(design), null);
  assert.equal(designHighlightColor(design), null);
  design = withHighlightFont(design, 'book');
  design = withHighlightColor(design, '#9A3E16');
  assert.equal(designHighlightFont(design), 'book');
  assert.equal(designHighlightColor(design), '#9a3e16');
  const theme = designTheme(readDesign(design));
  assert.equal(theme.highlightFont, listed('book'));
  assert.equal(theme.highlightColor, '#9a3e16');
  // Headings keep their own font.
  assert.equal(theme.headingFont, listed('slab'));
  assert.equal(theme.displayFont, listed('slab'));
  const style = siteThemeStyle(theme) as Record<string, string>;
  assert.equal(style['--site-highlight-font'], listed('book'));
  assert.equal(style['--site-highlight-color'], '#9a3e16');
  // A colour too light to read on a light page isn't kept.
  assert.ok(highlightColorProblem(design, '#f6e0d0'));
  assert.equal(withHighlightColor(design, '#f6e0d0'), design);
  assert.equal(withHighlightColor(design, 'url(x)'), design);
  // One a title can carry (3 to 1) is kept as picked, and small words get a
  // shade of it that reads as text does (#731).
  assert.equal(highlightColorProblem(design, '#DC6530'), null);
  const orange = withHighlightColor(design, '#DC6530');
  assert.equal(designHighlightColor(orange), '#dc6530');
  const shades = siteThemeStyle(designTheme(orange)) as Record<string, string>;
  assert.equal(shades['--site-highlight-color'], '#dc6530');
  assert.match(shades['--site-highlight-small'] ?? '', /^#[0-9a-f]{6}$/);
  assert.notEqual(shades['--site-highlight-small'], '#dc6530');
  // Back to the heading font and the words' own colour.
  const back = withHighlightColor(withHighlightFont(design, null), null);
  assert.equal(back.highlightFont, undefined);
  assert.equal(back.highlightColor, undefined);
  // An unknown font changes nothing; a new look clears both.
  assert.equal(withHighlightFont(design, 'comic'), design);
  const moved = withLook(design, 'bold');
  assert.equal(moved.highlightFont, undefined);
  assert.equal(moved.highlightColor, undefined);
  // Nothing unsafe is read from a save.
  const read = readDesign({
    highlightFont: 'x; } h1 { display: none',
    highlightColor: 'url(x)',
  });
  assert.equal(read.highlightFont, undefined);
  assert.equal(read.highlightColor, undefined);
});

test('the page and a section give one answer for a highlight colour (#731)', () => {
  const design = readDesign({ colors: { bg: '#F6F0E6', surface: '#FFFFFF' } });
  // Bright enough for a title, so both take it.
  assert.equal(highlightColorProblem(design, '#DC6530'), null);
  assert.equal(highlightColorProblem(design, '#DC6530', {}), null);
  assert.equal(
    highlightColorProblem(design, '#DC6530', { tone: 'surface' }),
    null
  );
  const kept = withHighlightColor(design, '#DC6530');
  assert.equal(designHighlightColor(kept), '#dc6530');
  // Small words use a deeper shade, which the Design tab names.
  const [{ version, shade }] = highlightShades(kept);
  assert.equal(version, 'light');
  assert.ok(contrastRatio(shade, '#F6F0E6')! >= 4.5);
  // One that reads as it is needs none, and one too faint is refused by both.
  assert.deepEqual(highlightShades(withHighlightColor(design, '#9A3E16')), []);
  assert.deepEqual(highlightShades(design), []);
  const page = highlightColorProblem(design, '#F2C9A8');
  assert.equal(page?.needed, 3);
  assert.deepEqual(highlightColorProblem(design, '#F2C9A8', {}), page);
  // A section's own card colour is what its words sit on.
  assert.ok(
    highlightColorProblem(design, '#DC6530', { colors: { surface: '#C85A28' } })
  );
});

test('a colour for words set apart that stops reading isn’t drawn', () => {
  const light = withHighlightColor(lookDesign('clean'), '#9A3E16');
  assert.equal(designTheme(light).highlightColor, '#9a3e16');
  // The page turned dark around it: the words go back to their own colour.
  const dark = withBackground(light, '#111111', 'light');
  assert.equal(designTheme(dark).highlightColor, undefined);
});

test('headings and subheadings take a colour of their own', () => {
  let design = lookDesign('clean');
  assert.equal(designHeadingColor(design, 'heading'), null);
  assert.equal(designHeadingColor(design, 'subheading'), null);
  design = withHeadingColor(design, 'heading', '#9A3E16');
  design = withHeadingColor(design, 'subheading', '#1F4E79');
  assert.equal(designHeadingColor(design, 'heading'), '#9a3e16');
  assert.equal(designHeadingColor(design, 'subheading'), '#1f4e79');
  const theme = designTheme(readDesign(design));
  assert.equal(theme.headingColor, '#9a3e16');
  assert.equal(theme.subheadingColor, '#1f4e79');
  const style = siteThemeStyle(theme) as Record<string, string>;
  assert.equal(style['--site-heading-color'], '#9a3e16');
  assert.equal(style['--site-subheading-color'], '#1f4e79');
  // A colour too light to read on a light page isn't kept, nor a word.
  assert.ok(headingColorProblem(design, '#f6e0d0'));
  assert.equal(withHeadingColor(design, 'heading', '#f6e0d0'), design);
  assert.equal(withHeadingColor(design, 'subheading', 'url(x)'), design);
  // Back to the text colour, one at a time.
  const back = withHeadingColor(design, 'heading', null);
  assert.equal(back.headingColor, undefined);
  assert.equal(back.subheadingColor, '#1f4e79');
  // A new look clears both.
  const moved = withLook(design, 'bold');
  assert.equal(moved.headingColor, undefined);
  assert.equal(moved.subheadingColor, undefined);
  // Nothing unsafe is read from a save.
  const read = readDesign({
    headingColor: 'url(x)',
    subheadingColor: 'red; } h1 { display: none',
  });
  assert.equal(read.headingColor, undefined);
  assert.equal(read.subheadingColor, undefined);
  // The page turned dark around them: headings go back to the text colour.
  const dark = withBackground(design, '#111111', 'light');
  assert.equal(designTheme(dark).headingColor, undefined);
  assert.equal(designTheme(dark).subheadingColor, undefined);
});

test('a page that follows the device has heading colours for each version', () => {
  let design = withScheme(lookDesign('clean'), 'auto');
  assert.equal(design.scheme, 'auto');
  // The light version's maroon doesn't read on the dark page, but it's
  // checked on the light one alone, so it's kept.
  assert.equal(headingColorProblem(design, '#9A3E16', 'light'), null);
  assert.equal(headingColorProblem(design, '#9A3E16', 'dark')?.version, 'dark');
  design = withHeadingColor(design, 'heading', '#9A3E16', 'light');
  assert.equal(designHeadingColor(design, 'heading', 'light'), '#9a3e16');
  assert.equal(designHeadingColor(design, 'heading', 'dark'), null);
  // A dark colour too dark to read there isn't kept; a light one is.
  assert.equal(withHeadingColor(design, 'heading', '#9A3E16', 'dark'), design);
  design = withHeadingColor(design, 'heading', '#F2A97E', 'dark');
  design = withHeadingColor(design, 'subheading', '#1F4E79', 'light');
  assert.equal(designHeadingColor(design, 'heading', 'dark'), '#f2a97e');
  assert.equal(designHeadingColor(design, 'heading', 'light'), '#9a3e16');
  const theme = designTheme(readDesign(design));
  assert.equal(theme.headingColor, '#9a3e16');
  assert.equal(theme.darkHeadingColor, '#f2a97e');
  assert.equal(theme.subheadingColor, '#1f4e79');
  // No dark colour of its own: the dark version's text colour, not the
  // light version's blue, which was never checked on it.
  assert.equal(
    theme.darkSubheadingColor,
    designColors(design, 'dark').text ?? '#f4f4f8'
  );
  const style = siteThemeStyle(theme) as Record<string, string>;
  assert.equal(style['--site-light-heading-color'], '#9a3e16');
  assert.equal(style['--site-dark-heading-color'], '#f2a97e');
  // Back to the text colour in one version, the other stays.
  const back = withHeadingColor(design, 'heading', null, 'dark');
  assert.equal(back.darkHeadingColor, undefined);
  assert.equal(back.headingColor, '#9a3e16');
  // A light or dark page has no dark version's colours, from a save or a
  // change of scheme.
  assert.equal(
    readDesign({ darkHeadingColor: '#f2a97e' }).darkHeadingColor,
    undefined
  );
  const light = withScheme(design, 'light');
  assert.equal(light.darkHeadingColor, undefined);
  assert.equal(designHeadingColor(light, 'heading', 'dark'), '#9a3e16');
  assert.equal(designTheme(light).darkHeadingColor, undefined);
  // A new look clears every one.
  const moved = withLook(design, 'bold');
  assert.equal(moved.headingColor, undefined);
  assert.equal(moved.darkHeadingColor, undefined);
});

test('a section’s own colour for words set apart has to read on it', () => {
  const draft = (highlightColor: string) =>
    ({
      theme: lookDesign('clean'),
      legal: {},
      pages: [
        {
          title: 'Home',
          blocks: [
            {
              id: 'b1',
              type: 'section-heading',
              props: { title: 'Hello', highlightColor },
            },
          ],
        },
      ],
    }) as unknown as Parameters<typeof publishProblems>[0];
  const fix = (color: string) =>
    publishProblems(draft(color)).find((one) => one.blockId === 'b1');
  assert.equal(fix('#9A3E16'), undefined);
  assert.match(
    fix('#f6e0d0')?.problems.join(' ') ?? '',
    /Words set apart in its colour read at/
  );
});

test('the old ready pairs map onto the heading font', () => {
  const pair = withFont(lookDesign('clean'), 'book-plain');
  assert.equal(designHeadingFont(pair), 'book');
  assert.equal(designBodyFont(pair), 'plain');
  assert.equal(designHeadingFont(withFont(pair, 'code')), null);
  // A look's second font alone isn't a heading font: headings stay as they were.
  assert.equal(designHeadingFont(lookDesign('bold')), null);
});

test('the text size is compact, normal or large', () => {
  assert.equal(designTextSize({}), 'normal');
  const large = withTextSize(lookDesign('soft'), 'large');
  assert.equal(readDesign(large).textSize, 'large');
  assert.equal(
    siteThemeAttributes(designTheme(large))['data-text-size'],
    'large'
  );
  // Normal is every page's own, so it isn't saved.
  assert.equal('textSize' in withTextSize(large, 'normal'), false);
  assert.equal(readDesign({ textSize: 'normal' }).textSize, undefined);
  assert.equal(readDesign({ textSize: 'huge' }).textSize, undefined);
  // A new look keeps the size and the creator's own fonts.
  const moved = withLook(withOwnFont(large, INTER), 'paper');
  assert.equal(moved.textSize, 'large');
  assert.deepEqual(moved.fonts, [INTER]);
});

test('uploaded fonts are kept only from this app, and picked by name', () => {
  let design = withOwnFont(withOwnFont({}, INTER), INTER_ITALIC);
  assert.deepEqual(readDesign(design).fonts, [INTER, INTER_ITALIC]);
  assert.ok(
    designFontChoices(design).some((one) => one.own && one.id === 'Inter')
  );
  design = withHeadingFont(withBodyFont(design, 'Inter'), 'Inter');
  assert.equal(designBodyFont(design), 'Inter');
  assert.equal(designHeadingFont(design), 'Inter');
  assert.deepEqual(pageFontPreloads(readDesign(design)), [
    { href: INTER.src, type: 'font/woff2' },
  ]);
  // A file from anywhere else, or a name that could break CSS, is dropped.
  assert.equal(
    readDesign({
      fonts: [
        { ...INTER, src: 'https://example.com/fonts/a.woff2' },
        { ...INTER, family: 'Inter"}body{x' },
        {
          ...INTER,
          src: `${appUrl}/files/11111111-1111-4111-8111-111111111111`,
        },
      ],
    }).fonts,
    undefined
  );
  assert.deepEqual(
    withOwnFont({}, { ...INTER, src: 'https://example.com/a.woff2' }),
    {}
  );
  // The same name, weight and style replaces the old file.
  const newer = {
    ...INTER,
    src: fontAt('33333333-3333-4333-8333-333333333333'),
  };
  assert.deepEqual(withOwnFont(design, newer).fonts, [INTER_ITALIC, newer]);
  // At most MAX_FONT_FACES files (80: 20 families in four styles, ui#481).
  let full = {};
  for (let n = 0; n < MAX_FONT_FACES + 2; n++)
    full = withOwnFont(full, {
      ...INTER,
      weight: 100 + n * 10,
      weightTo: 100 + n * 10,
      src: fontAt(
        `444${String(n).padStart(5, '0')}-4444-4444-8444-444444444444`
      ),
    });
  assert.equal(fontRoom(full), 0);
  assert.equal((full as { fonts?: unknown[] }).fonts?.length, MAX_FONT_FACES);
});

test('removing an uploaded font puts what used it back', () => {
  const design = withHeadingFont(
    withBodyFont(withOwnFont(lookDesign('clean'), INTER), 'Inter'),
    'Inter'
  );
  const gone = withoutOwnFont(design, INTER.src);
  assert.equal(gone.fonts, undefined);
  assert.equal(designHeadingFont(gone), null);
  assert.equal(designBodyFont(gone), 'plain');
  // With another file of the same name left, nothing changes but the list.
  const two = withOwnFont(design, INTER_ITALIC);
  const one = withoutOwnFont(two, INTER_ITALIC.src);
  assert.equal(designBodyFont(one), 'Inter');
  assert.equal(designHeadingFont(one), 'Inter');
});

test('even rows are kept, stay across looks and reach the page', () => {
  assert.equal(designRows(readDesign({})), 'auto');
  assert.equal(readDesign({ rows: 'wide' }).rows, undefined);
  const even = withRows(readDesign({ look: 'clean' }), 'even');
  assert.equal(readDesign(even).rows, 'even');
  assert.equal(withLook(even, 'night').rows, 'even');
  assert.equal(designTheme(even).rows, 'even');
  assert.equal(withRows(even, 'auto').rows, undefined);
});

test('the menu between pages is Shelf until another is picked, and stays across looks (#6)', () => {
  assert.equal(designMenu(readDesign({})), 'shelf');
  assert.equal(readDesign({ menu: 'burger' }).menu, undefined);
  for (const menu of ['index', 'side'] as const) {
    const picked = withMenu(readDesign({ look: 'clean' }), menu);
    assert.equal(designMenu(readDesign(picked)), menu);
    assert.equal(withLook(picked, 'night').menu, menu);
    assert.equal(designTheme(picked).menu, menu);
    assert.equal('menu' in withMenu(picked, 'shelf'), false);
  }
  assert.deepEqual(
    DESIGN_MENUS.map((one) => one.id),
    ['shelf', 'index', 'side']
  );
});

test('a right-to-left page language makes the live page read right to left (ui#471)', () => {
  assert.equal(pageDirection(readDesign({ language: 'ar' })), 'rtl');
  assert.equal(pageDirection(readDesign({ language: 'he' })), 'rtl');
  assert.equal(pageDirection(readDesign({ language: 'ur-PK' })), 'rtl');
  assert.equal(pageDirection(readDesign({ language: 'hi' })), undefined);
  assert.equal(pageDirection(readDesign({})), undefined);
});

test('a pair also points the page’s text styles at its fonts (app#1154)', () => {
  const styled = withTypeScale(readDesign({}), {
    title: { family: 'g:lora', size: 40 },
    body: { family: 'g:inter' },
    small: { size: 13 },
  });
  const paired = withFontPair(styled, { heading: 'cairo', text: 'tajawal' });
  assert.equal(designHeadingFont(paired), 'g:cairo');
  assert.equal(designBodyFont(paired), 'g:tajawal');
  assert.deepEqual(paired.typeScale, {
    title: { family: 'heading', size: 40 },
    body: { family: 'text' },
    small: { size: 13 },
  });
  // A page without text styles gets none.
  assert.equal(
    withFontPair(readDesign({}), { heading: 'cairo', text: 'tajawal' })
      .typeScale,
    undefined
  );
});

test('a pair is a ready-made one or two free fonts joined by + (app#1154)', () => {
  assert.deepEqual(fontPairOf('hindi-classic'), {
    id: 'hindi-classic',
    name: 'Hindi: classic',
    heading: 'tiro-devanagari-hindi',
    text: 'mukta',
    script: 'devanagari',
  });
  assert.deepEqual(fontPairOf('amiri+tajawal'), {
    heading: 'amiri',
    text: 'tajawal',
  });
  for (const bad of ['amiri+nope', 'amiri+tajawal+cairo', 'nope', '', 7])
    assert.equal(fontPairOf(bad), undefined, String(bad));
});

test('a page can be set to another language, and back to English (ui#471)', () => {
  const arabic = withLanguage(readDesign({}), 'ar');
  assert.equal(arabic.language, 'ar');
  assert.equal(pageDirection(arabic), 'rtl');
  assert.equal(withLanguage(arabic, 'pt-BR').language, 'pt-BR');
  // English, nothing or a broken tag takes it off, as every page starts.
  for (const tag of ['en', null, '', 'not a tag', 'ar"><b>'])
    assert.equal(withLanguage(arabic, tag).language, undefined, String(tag));
  assert.ok(isLanguageTag('zh-Hant-TW'));
  assert.ok(!isLanguageTag('x'.repeat(40)));
  // Every choice the Design tab offers is a tag a page keeps.
  for (const { tag } of PAGE_LANGUAGE_CHOICES)
    assert.equal(readDesign({ language: tag }).language, tag);
});

test('an uploaded font named in any script can be the page’s font, and survives a save', () => {
  // The stress test's font: it uploaded and was listed, but picking it for
  // words cleared the page's font, because the saved font list was read
  // with Latin letters only.
  for (const family of ['Schrift Größe Ñandú 字体', 'नोटो सान्स', 'خط عربي']) {
    const own = withOwnFont({}, { ...INTER, family });
    assert.deepEqual(ownFontNames(own), [family], family);
    const picked = withHighlightFont(
      withHeadingFont(withBodyFont(own, family), family),
      family
    );
    // As it's saved and read back, and as agents and the editor see it.
    const saved = readDesign(JSON.parse(JSON.stringify(picked)));
    assert.equal(designBodyFont(saved), family, family);
    assert.equal(designHeadingFont(saved), family, family);
    assert.equal(designHighlightFont(saved), family, family);
    assert.match(String(designTheme(saved).font), new RegExp(`^'${family}', `));
  }
});
