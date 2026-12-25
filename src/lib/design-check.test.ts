// The design check (design-check.ts): each finding from the dev trial of
// 19 Dec 2026, and a page with them fixed that passes. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { checkDesign, MIN_RING_TEXT, SUGGESTED_PHOTO } =
  await import('./design-check.ts');
const { readDesign } = await import('./design.ts');

const header = (props: Record<string, unknown>) => ({
  id: 'h1',
  type: 'creator-header',
  props: {
    name: 'Pratiksha',
    avatar: 'https://app.example/files/x',
    tagline: 'Software engineer sharing tech and AI.',
    ...props,
  },
});
const textBlock = (tag: Record<string, unknown>) => ({
  id: 't1',
  type: 'text-block',
  props: { text: 'I’m a software engineer.', tag },
});
const social = {
  id: 's0',
  type: 'social-icons',
  props: {
    links: [{ href: 'https://instagram.example/p', label: 'Instagram' }],
  },
};
const kinds = (input: Parameters<typeof checkDesign>[0]) =>
  checkDesign(input).map((one) => `${one.severity} ${one.kind}`);

// The page an agent made on its own in the trial.
const naive = {
  design: readDesign({}),
  pages: [
    {
      path: '',
      blocks: [
        header({
          wordRing: 'Tech • AI • Interviews • Experiences • Lifestyle •',
        }),
        textBlock({ text: 'About me', place: 'inside', corner: 'top-end' }),
      ],
    },
  ],
  shareTitle: null,
  pictureWidth: () => 160,
};

test('finds what the trial found on a page an agent made on its own', () => {
  const found = kinds(naive);
  assert.ok(found.includes('medium profile-small'));
  assert.ok(found.includes('medium ring-double-separator'));
  assert.ok(found.some((one) => /^(high|medium) small-text$/.test(one)));
  assert.ok(found.includes('medium badge-over-content'));
  assert.ok(found.includes('low starting-look'));
  assert.ok(found.includes('low no-share-title'));
  // The worst first.
  const order = { high: 0, medium: 1, low: 2 } as const;
  const severities = checkDesign(naive).map((one) => order[one.severity]);
  assert.deepEqual(
    severities,
    [...severities].sort((a, b) => a - b)
  );
  // Every finding says where and how to fix it.
  for (const one of checkDesign(naive)) {
    assert.ok(one.what.length > 10);
    assert.match(one.fix, /[a-z]+_[a-z]+/);
  }
  const ring = checkDesign(naive).find((one) => one.kind === 'small-text');
  assert.equal(ring?.section_id, 'h1');
  assert.equal(ring?.path, '');
});

test('the same page fixed as the trial fixed it has no high or medium finding', () => {
  const fixed = {
    ...naive,
    design: readDesign({ look: 'clean' }),
    pages: [
      {
        path: '',
        blocks: [
          header({
            avatarSize: SUGGESTED_PHOTO,
            wordRing: 'Tech • AI • Interviews • Experiences • Lifestyle',
          }),
          textBlock({ text: 'About me', place: 'above' }),
          social,
        ],
      },
    ],
    shareTitle: 'Pratiksha',
    pictureWidth: () => 400,
  };
  assert.deepEqual(kinds(fixed), []);
});

test('ring words: few words on a small photo are fine, many shrink below the floor', () => {
  const at = (avatarSize: number, wordRing: string) =>
    checkDesign({
      ...naive,
      pages: [{ path: '', blocks: [header({ avatarSize, wordRing })] }],
    }).find((one) => one.kind === 'small-text');
  assert.equal(at(136, 'Coding • Backend • AI • Hindi'), undefined);
  const small = at(76, 'Tech • AI • Interviews • Experiences • Lifestyle');
  assert.ok(small);
  assert.match(small.what, /px/);
  assert.ok(MIN_RING_TEXT >= 10);
  // No ring, no ring findings.
  assert.deepEqual(
    checkDesign({
      ...naive,
      pages: [{ path: '', blocks: [header({ avatarSize: 136 })] }],
    })
      .map((one) => one.kind)
      .filter((kind) => /ring|small-text/.test(kind)),
    []
  );
});

test('a soft photo file is low, and unknown sizes say nothing', () => {
  const page = { path: '', blocks: [header({ avatarSize: 136 })] };
  const soft = checkDesign({
    ...naive,
    pages: [page],
    pictureWidth: () => 160,
  });
  assert.ok(
    soft.some((one) => one.kind === 'picture-small' && one.severity === 'low')
  );
  const unknown = checkDesign({
    ...naive,
    pages: [page],
    pictureWidth: () => null,
  });
  assert.equal(
    unknown.some((one) => one.kind === 'picture-small'),
    false
  );
});

test('a badge above or across the edge is fine; only one pinned inside is flagged', () => {
  for (const place of ['above', 'edge', undefined])
    assert.equal(
      checkDesign({
        ...naive,
        pages: [{ path: '', blocks: [textBlock({ text: 'New', place })] }],
      }).some((one) => one.kind === 'badge-over-content'),
      false,
      String(place)
    );
  // A badge with no words draws nothing.
  assert.equal(
    checkDesign({
      ...naive,
      pages: [
        { path: '', blocks: [textBlock({ text: ' ', place: 'inside' })] },
      ],
    }).some((one) => one.kind === 'badge-over-content'),
    false
  );
});

test('colours that don’t read are high: card words and button words', () => {
  const found = checkDesign({
    ...naive,
    design: readDesign({
      look: 'clean',
      sectionDefaults: {
        surface: { fill: 'solid', color: '#222222' },
        buttonStyle: { fill: '#f5f5f5', ink: '#ffffff' },
      },
    }),
    pages: [],
    shareTitle: 'x',
  });
  const contrast = found.filter((one) => one.kind === 'low-contrast');
  assert.ok(contrast.length >= 2, JSON.stringify(found));
  assert.ok(contrast.every((one) => one.severity === 'high'));
  assert.ok(contrast.some((one) => /cards/.test(one.what)));
  assert.ok(contrast.some((one) => /Button/.test(one.what)));
});

test('words a screen reader reads: vague links, file names as alt, the page language', () => {
  const page = (
    blocks: { id: string; type: string; props: Record<string, unknown> }[]
  ) => ({
    ...naive,
    design: readDesign({ look: 'clean' }),
    shareTitle: 'x',
    pages: [{ path: '', blocks: [...blocks, social] }],
  });
  const kindsOf = (input: Parameters<typeof checkDesign>[0]) =>
    checkDesign(input).map((one) => one.kind);
  // The trial's links and pictures were all specific: nothing to flag.
  const good = page([
    {
      id: 'l1',
      type: 'link-list',
      props: {
        links: [
          { label: 'Big Tech interview roadmap', href: 'https://a.example/1' },
          {
            label: '7-day AI Engineering roadmap',
            href: 'https://a.example/2',
          },
        ],
      },
    },
    {
      id: 'i1',
      type: 'site-image',
      props: { src: 'https://a.example/p', alt: 'A tray of iced cookies' },
    },
    {
      id: 's1',
      type: 'social-icons',
      props: { links: [{ href: 'https://a.example/ig', label: 'Instagram' }] },
    },
  ]);
  assert.deepEqual(kindsOf(good), []);
  // Spanish words in Latin letters on an English page are not flagged.
  assert.deepEqual(
    kindsOf(
      page([
        {
          id: 't',
          type: 'text-block',
          props: { text: 'Hecho con amor. 7 luces, 7 deseos.' },
        },
      ])
    ),
    []
  );

  const bad = page([
    {
      id: 'l1',
      type: 'link-list',
      props: {
        links: [
          { label: 'Click here', href: 'https://a.example/1' },
          { label: 'Shop', href: 'https://a.example/2' },
          { label: 'Shop', href: 'https://a.example/3' },
        ],
      },
    },
    {
      id: 'i1',
      type: 'site-image',
      props: { src: 'https://a.example/p', alt: 'IMG_2041.jpg' },
    },
  ]);
  const found = checkDesign(bad);
  const vague = found.find((one) => one.kind === 'vague-link');
  assert.equal(vague?.section_id, 'l1');
  assert.match(vague?.fix ?? '', /links\[0\]\.label/);
  assert.ok(found.some((one) => one.kind === 'same-words-different-links'));
  assert.match(
    found.find((one) => one.kind === 'alt-not-description')?.fix ?? '',
    /alt/
  );

  // A page written in Devanagari but set to English.
  const hindi = page([
    {
      id: 't',
      type: 'text-block',
      props: {
        text: 'नमस्ते, मैं हेमू हूँ। मैं हिंदी में समझाता हूँ कि ऐप कैसे काम करते हैं: एपीआई, डेटाबेस, लॉगिन और टोकन।',
      },
    },
  ]);
  assert.ok(kindsOf(hindi).includes('page-language'));
  assert.deepEqual(
    kindsOf({
      ...hindi,
      design: readDesign({ look: 'clean', language: 'hi' }),
    }),
    []
  );
});

test('a name in its own colour that is too faint on the page is high (axe found 1.19:1 on dev)', () => {
  const at = (nameTint: string) =>
    checkDesign({
      ...naive,
      design: readDesign({ look: 'clean' }),
      shareTitle: 'x',
      pages: [{ path: '', blocks: [header({ avatarSize: 136, nameTint })] }],
    }).filter((one) => one.kind === 'low-contrast');
  const faint = at('#e8e4dc');
  assert.equal(faint.length, 1);
  assert.equal(faint[0].severity, 'high');
  assert.equal(faint[0].section_id, 'h1');
  assert.deepEqual(at('#2d2616'), []);
});

test('who the creator is: an intro line and their own profiles, for search and AI answers', () => {
  const base = {
    ...naive,
    design: readDesign({ look: 'clean' }),
    shareTitle: 'x',
  };
  const bare = checkDesign({
    ...base,
    pages: [{ path: '', blocks: [header({ avatarSize: 136, tagline: '' })] }],
  });
  assert.ok(
    bare.some(
      (one) => one.kind === 'no-intro-line' && one.severity === 'medium'
    )
  );
  assert.ok(
    bare.some((one) => one.kind === 'no-own-profiles' && one.severity === 'low')
  );
  const full = checkDesign({
    ...base,
    pages: [{ path: '', blocks: [header({ avatarSize: 136 }), social] }],
  });
  assert.deepEqual(
    full.map((one) => one.kind).filter((kind) => /intro|profiles/.test(kind)),
    []
  );
  // An icon row with no links yet doesn't count.
  const empty = checkDesign({
    ...base,
    pages: [
      {
        path: '',
        blocks: [
          header({ avatarSize: 136 }),
          { ...social, props: { links: [] } },
        ],
      },
    ],
  });
  assert.ok(empty.some((one) => one.kind === 'no-own-profiles'));
});

test('fonts the text styles name count toward too many fonts (app#1142)', () => {
  const page = (typeScale: unknown) =>
    kinds({
      ...naive,
      design: readDesign({
        font: 'g:inter',
        headingFont: 'g:playfair-display',
        typeScale,
      }),
    });
  // Styles that follow the page's own fonts add none.
  assert.ok(
    !page({
      title: { family: 'heading', size: 48 },
      body: { family: 'text' },
    }).includes('low too-many-fonts')
  );
  // A third free font in a style is one too many.
  assert.ok(
    page({ title: { family: 'g:lora', size: 48 } }).includes(
      'low too-many-fonts'
    )
  );
});

test('a page font without the letters of the page’s words is found (ui#471)', async () => {
  const { withBodyFont, withHeadingFont } = await import('./design.ts');
  const arabicWords = [
    {
      path: '',
      blocks: [
        header({ tagline: 'مرحبا، أنا مصممة جرافيك في القاهرة' }),
        social,
      ],
    },
  ];
  const at = (design: ReturnType<typeof readDesign>) =>
    checkDesign({
      ...naive,
      shareTitle: 'x',
      design,
      pages: arabicWords,
    }).filter((one) => one.kind === 'font-script');
  const base = readDesign({ look: 'clean', language: 'ar' });
  const found = at(withHeadingFont(withBodyFont(base, 'g:inter'), 'g:cairo'));
  assert.equal(found.length, 1);
  assert.equal(found[0].severity, 'medium');
  assert.match(found[0].what, /body font \(g:inter\) has no Arabic letters/);
  assert.match(found[0].fix, /list_fonts with script "arabic"/);
  // A free font with the letters, or a device font, is fine.
  assert.deepEqual(at(withBodyFont(base, 'g:tajawal')), []);
  assert.deepEqual(at(base), []);
  // Chinese characters point to the Japanese fonts; Hebrew has none yet.
  const words = (text: string) => [
    { path: '', blocks: [header({ tagline: text }), social] },
  ];
  const inter = withBodyFont(readDesign({ look: 'clean' }), 'g:inter');
  const han = checkDesign({
    ...naive,
    shareTitle: 'x',
    design: inter,
    pages: words('東京の写真家'),
  }).find((one) => one.kind === 'font-script');
  assert.match(han?.fix ?? '', /script "japanese"/);
  const hebrew = checkDesign({
    ...naive,
    shareTitle: 'x',
    design: inter,
    pages: words('שלום, אני צלמת'),
  }).find((one) => one.kind === 'font-script');
  assert.match(hebrew?.fix ?? '', /no free font does yet/);
});

test('a page styled by hand is not in the starting look (#1237)', () => {
  const look = (design: Record<string, unknown>) =>
    kinds({ ...naive, design: readDesign(design) }).includes(
      'low starting-look'
    );
  assert.equal(look({}), true);
  assert.equal(look({ corners: 'round' }), true);
  assert.equal(look({ look: 'clean' }), false);
  assert.equal(
    look({ colors: { bg: '#fff7ed', text: '#1c1917', accent: '#9a3412' } }),
    false
  );
  assert.equal(look({ font: 'g:inter' }), false);
});

test('social cards link the creator’s own profiles too (#1237)', () => {
  const card = (props: Record<string, unknown>) =>
    kinds({
      ...naive,
      pages: [
        {
          path: '',
          blocks: [header({}), { id: 'c', type: 'social-card', props }],
        },
      ],
    }).includes('low no-own-profiles');
  assert.equal(card({ platform: 'instagram', handle: 'maya' }), false);
  assert.equal(
    card({ platform: 'spotify', href: 'https://open.spotify.com/artist/x' }),
    false
  );
  // Spotify makes no link from a handle, so this card links nowhere.
  assert.equal(card({ platform: 'spotify', handle: 'maya' }), true);
});

test('a paid link with no label has to say so in its words (#1252)', () => {
  const check = (
    links: Record<string, unknown>[],
    design: Record<string, unknown> = {}
  ) =>
    checkDesign({
      ...naive,
      design: readDesign(design),
      pages: [
        {
          path: '',
          blocks: [{ id: 'l1', type: 'link-list', props: { links } }],
        },
      ],
    }).filter((one) => one.kind === 'paid-link-unlabelled');
  const link = (label: string, more: Record<string, unknown> = {}) => ({
    label,
    href: 'https://shop.example/x',
    sponsored: 'hidden',
    ...more,
  });

  const [found, ...rest] = check([
    link('My favourite camera (affiliate)'),
    link('My favourite tripod'),
  ]);
  assert.deepEqual(rest, []);
  assert.equal(found.severity, 'medium');
  assert.equal(found.section_id, 'l1');
  assert.match(found.what, /My favourite tripod/);
  assert.match(found.fix, /links\[1\]\.sponsored/);

  // Said in the line under it, in any case, or with a hashtag.
  assert.deepEqual(
    check([
      link('Camera', { description: 'I earn a Commission' }),
      link('Lens #ad'),
    ]),
    []
  );
  // Part of another word isn't saying it.
  assert.equal(check([link('Download my unpaid address book')]).length, 1);
  // A visible label, or a link that isn't paid, needs no words.
  assert.deepEqual(
    check([
      link('Camera', { sponsored: true }),
      link('Camera', { sponsored: 'affiliate' }),
      link('Camera', { sponsored: false }),
    ]),
    []
  );
  // In the page's own language; one we have no words for isn't judged.
  assert.deepEqual(check([link('Kamera (Werbung)')], { language: 'de' }), []);
  assert.equal(check([link('Kamera (Werbung)')]).length, 1);
  assert.equal(check([link('Meine Kamera')], { language: 'de' }).length, 1);
  assert.deepEqual(check([link('कैमरा, विज्ञापन')], { language: 'hi' }), []);
  assert.deepEqual(check([link('カメラ')], { language: 'ja' }), []);
});

test('finds what the creator’s own list finds (#734), with the tool to fix it', () => {
  const found = checkDesign({
    ...naive,
    design: readDesign({ customCss: 'a { outline: none }' }),
    pages: [
      {
        path: '',
        blocks: [
          {
            id: 'c1',
            type: 'social-card',
            props: {
              platform: 'instagram',
              handle: 'mia',
              tile: '2x2',
              pictures: [{ src: 'https://x.test/a.png' }],
            },
          },
        ],
      },
    ],
  });
  const picture = found.find((one) => one.kind === 'picture-not-described');
  assert.equal(picture?.section_id, 'c1');
  assert.match(picture!.fix, /^update_section with pictures\.0\.alt /);
  const outlines = found.filter((one) => one.kind === 'focus-outline-hidden');
  assert.equal(outlines.length, 1);
  assert.match(outlines[0].fix, /^set_design with custom_css /);
});
