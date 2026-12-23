// The help guides' reader and search (#37), and the guides themselves in
// docs/help/. Run with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  GUIDE_SLUG,
  guideCount,
  headingId,
  parseInline,
  parseMarkdown,
  PICTURE_PATH,
  PICTURE_SIZE,
  plainText,
  readGuide,
  safeHref,
  searchGuides,
  searchWords,
  type Block,
  type Guide,
  type Inline,
} from './help.ts';

const HELP = new URL('../../docs/help/', import.meta.url);

test('headings, paragraphs and lists become blocks', () => {
  const blocks = parseMarkdown(
    [
      '# Title',
      '',
      'First line',
      'carries on.',
      '',
      '## Steps',
      '',
      '1. One',
      '2. Two that',
      '   wraps.',
      '',
      '- A',
      '* B',
      '',
      '### Deeper',
      '#### Deepest',
      '###### Too deep',
    ].join('\n')
  );
  assert.deepEqual(blocks, [
    {
      type: 'heading',
      level: 1,
      id: 'title',
      children: [{ type: 'text', text: 'Title' }],
    },
    {
      type: 'paragraph',
      children: [{ type: 'text', text: 'First line carries on.' }],
    },
    {
      type: 'heading',
      level: 2,
      id: 'steps',
      children: [{ type: 'text', text: 'Steps' }],
    },
    {
      type: 'list',
      ordered: true,
      start: 1,
      items: [
        [{ type: 'text', text: 'One' }],
        [{ type: 'text', text: 'Two that wraps.' }],
      ],
    },
    {
      type: 'list',
      ordered: false,
      start: 1,
      items: [[{ type: 'text', text: 'A' }], [{ type: 'text', text: 'B' }]],
    },
    {
      type: 'heading',
      level: 3,
      id: 'deeper',
      children: [{ type: 'text', text: 'Deeper' }],
    },
    {
      type: 'heading',
      level: 4,
      id: 'deepest',
      children: [{ type: 'text', text: 'Deepest' }],
    },
    {
      type: 'heading',
      level: 4,
      id: 'too-deep',
      children: [{ type: 'text', text: 'Too deep' }],
    },
  ]);
});

test('a list keeps going across blank lines, and starts where it says', () => {
  const [list] = parseMarkdown('3. Three\n\n4. Four\n\nAfter');
  assert.deepEqual(list, {
    type: 'list',
    ordered: true,
    start: 3,
    items: [
      [{ type: 'text', text: 'Three' }],
      [{ type: 'text', text: 'Four' }],
    ],
  });
  assert.equal(parseMarkdown('3. Three\n\n4. Four\n\nAfter').length, 2);
  // A heading straight after a list ends it.
  assert.equal(parseMarkdown('- A\n## Next').length, 2);
});

test('the same heading twice gets two ids', () => {
  const ids = parseMarkdown('## Steps\n\n## Steps\n\n## Steps').map((block) =>
    block.type === 'heading' ? block.id : ''
  );
  assert.deepEqual(ids, ['steps', 'steps-2', 'steps-3']);
  assert.equal(headingId('If something goes wrong'), 'if-something-goes-wrong');
  assert.equal(headingId('Café’s menu!'), 'cafes-menu');
  assert.equal(headingId('!!!'), 'section');
});

test('strong, emphasis and code', () => {
  assert.deepEqual(parseInline('Choose **Sign in**, *then* `wait`.'), [
    { type: 'text', text: 'Choose ' },
    { type: 'strong', children: [{ type: 'text', text: 'Sign in' }] },
    { type: 'text', text: ', ' },
    { type: 'em', children: [{ type: 'text', text: 'then' }] },
    { type: 'text', text: ' ' },
    { type: 'code', text: 'wait' },
    { type: 'text', text: '.' },
  ]);
  assert.deepEqual(parseInline('__strong__ and _em_'), [
    { type: 'strong', children: [{ type: 'text', text: 'strong' }] },
    { type: 'text', text: ' and ' },
    { type: 'em', children: [{ type: 'text', text: 'em' }] },
  ]);
  assert.deepEqual(parseInline('*a **b** c*'), [
    {
      type: 'em',
      children: [
        { type: 'text', text: 'a ' },
        { type: 'strong', children: [{ type: 'text', text: 'b' }] },
        { type: 'text', text: ' c' },
      ],
    },
  ]);
});

test('marks that open nothing stay as they are', () => {
  for (const text of [
    'snake_case_name',
    '2 * 3 * 4',
    'a ** b',
    '**not closed',
    'one `tick',
  ])
    assert.equal(plainText(parseInline(text)), text, text);
  assert.equal(plainText(parseInline('\\*not em\\*')), '*not em*');
});

test('code keeps its words exactly, marks and quotes too', () => {
  assert.deepEqual(parseInline('`sam-rivera *x* "y"`'), [
    { type: 'code', text: 'sam-rivera *x* "y"' },
  ]);
  const [fence] = parseMarkdown('```\n<b>bold</b>\n**x**\n```');
  assert.deepEqual(fence, { type: 'code', text: '<b>bold</b>\n**x**' });
});

test('straight quotes become curly ones', () => {
  assert.equal(
    plainText(parseInline('"We can\'t reach it" you\'ll see')),
    '“We can’t reach it” you’ll see'
  );
});

test('raw HTML is kept as words, never as HTML', () => {
  const html = '<script>alert(1)</script> <img src=x onerror=alert(1)>';
  assert.deepEqual(parseInline(html), [{ type: 'text', text: html }]);
  const blocks = parseMarkdown('<div onclick="x">\n\nHi\n\n</div>');
  assert.ok(
    blocks.every((block) => block.type === 'paragraph'),
    'HTML lines are paragraphs of plain text'
  );
  assert.equal(
    plainText((blocks[0] as Extract<Block, { type: 'paragraph' }>).children),
    '<div onclick=”x”>'
  );
});

test('links open only to https, other guides, the page and the app', () => {
  assert.equal(
    safeHref('https://levuche.com/pricing'),
    'https://levuche.com/pricing'
  );
  assert.equal(safeHref('sites.md'), '/help/sites');
  assert.equal(safeHref('./sites.md'), '/help/sites');
  assert.equal(
    safeHref('sites.md#take-your-page-down'),
    '/help/sites#take-your-page-down'
  );
  assert.equal(safeHref('#steps'), '#steps');
  assert.equal(safeHref('/new'), '/new');
  for (const bad of [
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    ' javascript:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,<b>x</b>',
    'vbscript:x',
    'http://levuche.com',
    'mailto:someone@example.com',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'https://user:pass@levuche.com',
    'https://',
    '../AUTH.md',
    'Sites.md',
    'sites.md?x=1',
    '',
  ])
    assert.equal(safeHref(bad), null, bad);
});

test('a link that may not open keeps its words', () => {
  assert.deepEqual(parseInline('See [the guide](sites.md).'), [
    { type: 'text', text: 'See ' },
    {
      type: 'link',
      href: '/help/sites',
      children: [{ type: 'text', text: 'the guide' }],
    },
    { type: 'text', text: '.' },
  ]);
  // Brackets inside the address: not read as a link at all, so no link.
  assert.ok(
    !parseInline('[**Click**](javascript:alert(1)) now').some(
      (inline) => inline.type === 'link'
    )
  );
  assert.deepEqual(parseInline('[x](javascript:void) y'), [
    { type: 'text', text: 'x y' },
  ]);
  assert.deepEqual(parseInline('<https://levuche.com>'), [
    {
      type: 'link',
      href: 'https://levuche.com/',
      children: [{ type: 'text', text: 'https://levuche.com' }],
    },
  ]);
  // Square brackets with no address after them are just words.
  assert.equal(plainText(parseInline('[DATE] and [x] y')), '[DATE] and [x] y');
});

test('a picture line names a file in public/guide-pictures, with its words', () => {
  assert.deepEqual(
    parseMarkdown(
      'Before.\n![The editor, with sections](pictures/editing-sections.png)\nAfter.'
    ),
    [
      { type: 'paragraph', children: [{ type: 'text', text: 'Before.' }] },
      {
        type: 'picture',
        src: '/guide-pictures/editing-sections.png',
        alt: 'The editor, with sections',
      },
      { type: 'paragraph', children: [{ type: 'text', text: 'After.' }] },
    ]
  );
  // Only a named picture of ours, with words: anything else is words.
  for (const line of [
    '![](pictures/a.png)',
    '![ ](pictures/a.png)',
    '![Away](https://example.com/a.png)',
    '![Up](pictures/../secret.png)',
    '![Other](pictures/a.svg)',
    '![Folder](pictures/sub/a.png)',
  ])
    assert.equal(parseMarkdown(line)[0].type, 'paragraph', line);
  // A picture adds nothing to what the search reads.
  assert.equal(
    readGuide('p', '# P\n\nWords.\n\n![Shown](pictures/p.png)').body,
    'Words.'
  );
});

test('a guide takes its title and summary from the file', () => {
  const guide = readGuide(
    'sample',
    '# Sample guide\n\nWhat it **does**.\n\n## Steps\n\n1. Go\n\n### More\n\nEnd.'
  );
  assert.equal(guide.slug, 'sample');
  assert.equal(guide.title, 'Sample guide');
  assert.equal(guide.summary, 'What it does.');
  assert.deepEqual(guide.headings, ['Steps', 'More']);
  assert.equal(guide.body, 'What it does. Steps Go More End.');
  assert.ok(
    !guide.blocks.some(
      (block) => block.type === 'heading' && block.level === 1
    ),
    'the title is left out of the blocks'
  );
  assert.equal(readGuide('no-title', 'Just words.').title, 'no-title');
});

const entry = (slug: string, title: string, summary = '', body = '') => ({
  slug,
  title,
  summary,
  headings: [],
  body,
});

const SAMPLE = [
  entry('signing-in', 'Signing in to Levuche', 'One account.', 'Sign out too.'),
  entry('sites', 'Your pages', 'Each page has an address.', 'Teammates.'),
  entry('publishing', 'Publishing your page', 'Put it live.', 'Café.'),
];

test('search finds guides by the starts of their words, in any case', () => {
  const slugs = (query: string) =>
    searchGuides(SAMPLE, query).map((guide) => guide.slug);
  assert.deepEqual(slugs(''), ['signing-in', 'sites', 'publishing']);
  assert.deepEqual(slugs('   '), ['signing-in', 'sites', 'publishing']);
  assert.deepEqual(slugs('PUB'), ['publishing']);
  assert.deepEqual(slugs('teammates'), ['sites']);
  assert.deepEqual(slugs('cafe'), ['publishing']);
  assert.deepEqual(slugs('lish'), []);
  assert.deepEqual(slugs('nothing like this'), []);
});

test('every word has to match, and title matches come first', () => {
  const slugs = (query: string) =>
    searchGuides(SAMPLE, query).map((guide) => guide.slug);
  assert.deepEqual(slugs('sign out'), ['signing-in']);
  assert.deepEqual(slugs('sign publish'), []);
  const guides = [
    entry('a', 'Other', 'Mentions page.'),
    entry('b', 'Page title'),
  ];
  assert.deepEqual(
    searchGuides(guides, 'page').map((guide) => guide.slug),
    ['b', 'a']
  );
});

test('search words ignore case, accents, apostrophes and marks', () => {
  assert.deepEqual(searchWords('Can’t PUBLISH, café!'), [
    'cant',
    'publish',
    'cafe',
  ]);
  assert.equal(guideCount(1), '1 guide');
  assert.equal(guideCount(3), '3 guides');
});

/* The guides themselves. */

const files = readdirSync(HELP).filter((name) => name.endsWith('.md'));
const guides: Guide[] = files.map((name) =>
  readGuide(name.slice(0, -3), readFileSync(new URL(name, HELP), 'utf8'))
);

/** Every link in some inlines. */
function links(inlines: Inline[]): string[] {
  return inlines.flatMap((inline) =>
    inline.type === 'link'
      ? [inline.href, ...links(inline.children)]
      : inline.type === 'strong' || inline.type === 'em'
        ? links(inline.children)
        : []
  );
}
const blockLinks = (block: Block) =>
  block.type === 'list'
    ? block.items.flatMap(links)
    : block.type === 'code' || block.type === 'picture'
      ? []
      : links(block.children);

test('every guide in docs/help is listed in src/lib/help-guides.ts', () => {
  assert.ok(files.length > 0);
  const list = readFileSync(
    new URL('./help-guides.ts', import.meta.url),
    'utf8'
  );
  for (const name of files) {
    assert.match(
      name.slice(0, -3),
      GUIDE_SLUG,
      `${name}: lowercase-with-hyphens`
    );
    assert.ok(
      list.includes(`'../../docs/help/${name}'`),
      `${name} is imported in help-guides.ts`
    );
  }
});

test('every guide has a title, a summary and what can go wrong', () => {
  for (const guide of guides) {
    assert.notEqual(guide.title, guide.slug, `${guide.slug}: a # title`);
    assert.ok(guide.summary.length > 20, `${guide.slug}: a first paragraph`);
    assert.ok(
      guide.headings.includes('If something goes wrong'),
      `${guide.slug}: an "If something goes wrong" section`
    );
  }
});

const PICTURES = new URL(`../../public${PICTURE_PATH}`, import.meta.url);

/** A PNG file's width and height, from its IHDR header. */
function pngSize(file: Buffer) {
  assert.equal(file.subarray(1, 4).toString('latin1'), 'PNG');
  return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
}

test('every guide picture is there, at its size, and every one is used', () => {
  const used = new Set<string>();
  for (const guide of guides)
    for (const block of guide.blocks) {
      if (block.type !== 'picture') continue;
      const name = block.src.slice(PICTURE_PATH.length);
      used.add(name);
      let file: Buffer;
      try {
        file = readFileSync(new URL(name, PICTURES));
      } catch {
        assert.fail(`${guide.slug}: public${block.src} is missing`);
      }
      assert.deepEqual(pngSize(file), PICTURE_SIZE, `${name}: its size`);
    }
  let onDisk: string[] = [];
  try {
    onDisk = readdirSync(PICTURES);
  } catch {
    // No pictures yet.
  }
  for (const name of onDisk)
    assert.ok(used.has(name), `public${PICTURE_PATH}${name} is in no guide`);
});

test('no screen carries the guides themselves, only their titles', () => {
  // What the (app) layout hands the help panel is sent with every screen.
  const layout = readFileSync(
    new URL('../app/(app)/layout.tsx', import.meta.url),
    'utf8'
  );
  assert.match(layout, /guides=\{GUIDE_TITLES\}/);
  assert.doesNotMatch(layout, /\bGUIDES\b|GUIDE_ENTRIES/);
  const titles = guides.map(({ slug, title }) => ({ slug, title }));
  assert.ok(JSON.stringify(titles).length < 3_000);
});

test('every link between guides goes to a guide and a heading that exist', () => {
  const bySlug = new Map(guides.map((guide) => [guide.slug, guide]));
  for (const guide of guides)
    for (const href of guide.blocks.flatMap(blockLinks)) {
      if (!href.startsWith('/help/') && !href.startsWith('#')) continue;
      const [slug, fragment] = href.startsWith('#')
        ? [guide.slug, href.slice(1)]
        : href.slice('/help/'.length).split('#');
      const target = bySlug.get(slug);
      assert.ok(target, `${guide.slug} links to a missing guide: ${href}`);
      if (fragment)
        assert.ok(
          target.blocks.some(
            (block) => block.type === 'heading' && block.id === fragment
          ),
          `${guide.slug} links to a missing heading: ${href}`
        );
    }
});

test('the team guide says what was decided for team roles (#440)', () => {
  const team = guides.find((guide) => guide.slug === 'team');
  assert.ok(team, 'docs/help/team.md');
  for (const heading of ['Roles', 'Leave a page', 'What only the owner can do'])
    assert.ok(team.headings.includes(heading), heading);
  for (const said of [
    'free, up to 10 people',
    'ownership can’t be handed',
    'can’t delete your Levuche account',
    'Connect the account that gets paid',
  ])
    assert.ok(
      team.body.replaceAll("'", '’').includes(said.replaceAll("'", '’')),
      said
    );
});
