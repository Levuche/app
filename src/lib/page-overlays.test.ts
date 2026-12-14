// Sheets and pop-ups over a page (C6): any link can open, over the page,
// the sections set to show in the pop-up of the name it links to, and a
// page that sets none of it draws as before. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { blockPanel, readyProps } = await import('./blocks.ts');
const { overlaySheets, readyBlocks } = await import('./page-overlays.ts');
const { sectionSettingsSchema } = await import('./agent/draft-tools.ts');

const card = (id: string, props: Record<string, unknown>) => ({
  id,
  type: 'link-card',
  props: { href: 'https://example.com/' + id, title: id, ...props },
});

test('a page with no pop-ups keeps every section as it was', () => {
  const blocks = [
    card('a', {}),
    { id: 't', type: 'text-block', props: { text: 'Hello' } },
    card('b', { size: 'lg', opens: { as: 'page' } }),
  ];
  const ready = readyBlocks(blocks, false);
  assert.deepEqual(
    ready.map((block) => block.props),
    blocks.map((block) => readyProps(block.type, block.props).props)
  );
  assert.ok(ready.every((block) => block.overlay === ''));
  assert.deepEqual(overlaySheets(ready), []);
});

test('a link to #name opens the sections set to show there, in page order', () => {
  const blocks = [
    card('guides', {
      href: '#guides',
      title: 'Guides from $12',
      opens: { as: 'sheet', subtitle: 'Each one is a PDF you keep.' },
    }),
    card('naming', { overlay: 'Guides' }),
    {
      id: 'call',
      type: 'text-block',
      props: {
        text: 'Book a free call.',
        actions: [{ label: 'Book now', href: '#book', opens: { as: 'popup' } }],
      },
    },
    card('colour', { overlay: 'guides' }),
    {
      id: 'book',
      type: 'text-block',
      props: { text: 'Pick a time.', overlay: 'book' },
    },
  ];
  const ready = readyBlocks(blocks, false);
  assert.deepEqual(
    ready.map((block) => block.overlay),
    ['', 'guides', '', 'guides', 'book']
  );
  const sheets = overlaySheets(ready);
  assert.deepEqual(
    sheets.map(({ overlay, blocks: inside }) => [
      overlay.kind,
      overlay.title,
      overlay.subtitle,
      inside.map((block) => block.id),
    ]),
    [
      // No heading of its own: it takes the link's words.
      [
        'sheet',
        'Guides from $12',
        'Each one is a PDF you keep.',
        ['naming', 'colour'],
      ],
      ['popup', 'Book now', undefined, ['book']],
    ]
  );
  // The links keep their setting, so they draw as buttons.
  assert.deepEqual(ready[0].props.opens, {
    as: 'sheet',
    subtitle: 'Each one is a PDF you keep.',
  });
});

test('a link to a pop-up with nothing in it goes to its address as usual', () => {
  const blocks = [
    card('empty', { href: '#nothing', opens: { as: 'popup' } }),
    card('other-page', { href: '/guides', opens: { as: 'sheet' } }),
    // A section in a pop-up that isn't filled in yet doesn't count.
    { id: 'half', type: 'link-card', props: { overlay: 'half' } },
    card('to-half', { href: '#half', opens: { as: 'sheet' } }),
  ];
  const ready = readyBlocks(blocks, false);
  assert.deepEqual(
    ready.map((block) => [block.id, 'opens' in block.props]),
    [
      ['empty', false],
      ['other-page', false],
      ['to-half', false],
    ]
  );
  assert.deepEqual(overlaySheets(ready), []);
});

test('the editor keeps a pop-up’s sections, unfinished ones too, to change them', () => {
  const blocks = [
    card('guides', { href: '#guides', opens: { as: 'sheet' } }),
    card('naming', { overlay: 'guides' }),
    { id: 'half', type: 'link-card', props: { overlay: 'guides' } },
  ];
  const ready = readyBlocks(blocks, true);
  assert.deepEqual(
    ready.map((block) => [block.id, block.overlay, block.missing.length > 0]),
    [
      ['guides', '', false],
      ['naming', 'guides', false],
      ['half', 'guides', true],
    ]
  );
  assert.deepEqual(
    overlaySheets(ready)[0].blocks.map((block) => block.id),
    ['naming']
  );
});

test('the panel and AI agents offer both settings, in plain words', () => {
  const panel = blockPanel('link-card')!;
  assert.ok(panel.look.some((field) => field.name === 'overlay'));
  assert.ok(panel.settings.some((field) => field.name === 'opens'));
  // Card buttons take the same shared setting.
  const actions = blockPanel('text-block')!.settings.find(
    (field) => field.name === 'actions'
  );
  assert.ok(
    actions?.type === 'list' &&
      actions.fields?.some((field) => field.name === 'opens')
  );
  const schema = sectionSettingsSchema('link-card') as {
    properties: Record<
      string,
      {
        description?: string;
        properties?: Record<string, { enum?: unknown[] }>;
      }
    >;
  };
  assert.deepEqual(schema.properties.opens.properties?.as.enum, [
    'page',
    'sheet',
    'popup',
  ]);
  assert.match(schema.properties.overlay.description ?? '', /#guides/);
});

test('the editor keeps a selling section’s picked price, which isn’t a field (#188)', () => {
  const featured = {
    id: 'f',
    type: 'featured-pack',
    props: { title: 'Wallpapers', productPriceShown: '$12.00' },
  };
  const [inEditor] = readyBlocks([featured], true);
  assert.equal(inEditor.props.productPriceShown, '$12.00');
  // Another section never carries it, and a live page has no selling section.
  const [other] = readyBlocks([card('a', { productPriceShown: '$1' })], true);
  assert.equal(other.props.productPriceShown, undefined);
  assert.deepEqual(readyBlocks([featured], false), []);
});

test('a player in a pop-up plays there on a live page, and the editor says so (app#996)', async () => {
  const { playsInOverlay } = await import('./page-overlays.ts');
  const plays: [string, Record<string, unknown>][] = [
    ['youtube-video', { video: 'https://youtu.be/dQw4w9WgXcQ' }],
    [
      'spotify-embed',
      { url: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' },
    ],
    ['link-embed', { url: 'https://vimeo.com/76979871' }],
    [
      'link-embed',
      { url: 'https://www.loom.com/share/0123456789abcdef0123456789abcdef' },
    ],
  ];
  for (const [type, props] of plays)
    assert.equal(
      playsInOverlay(type, props),
      true,
      `${type} ${JSON.stringify(props)}`
    );
  const doesnt: [string, Record<string, unknown>][] = [
    [
      'link-card',
      { href: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' },
    ],
    ['youtube-video', { video: '' }],
    ['youtube-video', {}],
    ['link-embed', { url: 'https://example.com/video' }],
  ];
  for (const [type, props] of doesnt)
    assert.equal(
      playsInOverlay(type, props),
      false,
      `${type} ${JSON.stringify(props)}`
    );
});
