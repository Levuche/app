// C16: link icons and markers, from @levuche/ui's registry. A link's far
// end (a round arrow, ↗ for another site, or nothing), an icon tile in its
// own colour, an emoji on a list row, and the tick's colour. The
// editor, the page and agents take them from ui; a section that sets none of
// them draws exactly as before. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { OFFERED_BLOCKS, blockPanel, readyProps, settingsProblems } =
  await import('./blocks.ts');
const { sectionSettingsSchema } = await import('./agent/draft-tools.ts');

const COMPONENTS: Record<string, unknown> = {
  'link-list': ui.LinkList,
  'link-card': ui.LinkCard,
  'featured-link': ui.FeaturedLink,
  'creator-header': ui.CreatorHeader,
};

/** A section as the page draws it, from what's saved, as HTML. */
function drawn(type: string, props: Record<string, unknown>) {
  const ready = readyProps(type, props);
  assert.deepEqual(ready.missing, [], type);
  return renderToStaticMarkup(
    createElement(COMPONENTS[type] as never, ready.props)
  );
}

/** The page gives every link row an icon by its address (`withIcons`). */
const withIcons = (links: { href: string }[]) =>
  links.map((link) => ({
    ...link,
    icon: createElement('svg', { 'data-app-icon': '' }),
  }));

const ROWS = [
  { label: 'Free guides', href: '/guides' },
  { label: 'Portfolio', href: 'https://example.com' },
];

test('link sections in the editor take a marker at their far end', () => {
  const taking = OFFERED_BLOCKS.filter((type) =>
    blockPanel(type)!.settings.some((field) => field.name === 'marker')
  );
  assert.deepEqual(
    [...taking].sort(),
    ['featured-link', 'link-card', 'link-list'].sort()
  );
  for (const type of taking) {
    const field = blockPanel(type)!.settings.find(
      (one) => one.name === 'marker'
    )!;
    assert.equal(field.type, 'choice', type);
    assert.deepEqual(
      [...(field.options ?? [])].sort(),
      ['arrow', 'auto', 'external', 'none'],
      type
    );
  }
});

test('a list marks its rows ↗ by their address, read out as another site', () => {
  const html = drawn('link-list', { links: ROWS, marker: 'auto' });
  const rows = html.split('<li').slice(1);
  assert.doesNotMatch(rows[0], /data-link-marker/);
  assert.match(rows[1], /data-link-marker="external"/);
  assert.match(rows[1], /<span class="sr-only">\(another site\)<\/span>/);
});

test('a link card and a featured link show ↗ when chosen', () => {
  const card = drawn('link-card', {
    title: 'My channel',
    href: 'https://example.com',
    marker: 'external',
  });
  assert.match(card, /data-link-marker="external"/);
  const featured = drawn('featured-link', {
    title: 'The new course',
    href: 'https://example.com',
    marker: 'external',
  });
  assert.match(featured, /data-link-marker="external"/);
});

test('sections without the new settings draw as they always have', () => {
  const samples: [string, Record<string, unknown>][] = [
    ['link-list', { links: ROWS }],
    ['link-card', { title: 'My channel', href: 'https://example.com' }],
    ['featured-link', { title: 'The new course', href: 'https://example.com' }],
    ['creator-header', { name: 'Gui', verified: true }],
  ];
  for (const [type, props] of samples) {
    const html = drawn(type, props);
    assert.doesNotMatch(html, /data-link-marker|data-icon-tile/, type);
    assert.equal(
      html,
      renderToStaticMarkup(createElement(COMPONENTS[type] as never, props)),
      type
    );
  }
  // The round arrow a card drew before, where the card had one.
  assert.match(
    drawn('link-card', { title: 'Mine', href: '/about' }),
    /bg-site-surface-2 flex size-8[^"]*rounded-full/
  );
});

test('a row’s emoji takes the place of the page’s icon, in a coloured tile', () => {
  const ready = readyProps('link-list', {
    iconColor: '#ffd9c2',
    links: [
      { ...ROWS[0], emoji: '📘' },
      { ...ROWS[1], emoji: '🎨', iconColor: '#c2e0ff' },
    ],
  });
  assert.deepEqual(ready.missing, []);
  const props = ready.props as { links: { href: string }[] };
  const html = renderToStaticMarkup(
    createElement(ui.LinkList as never, {
      ...props,
      links: withIcons(props.links),
    })
  );
  assert.match(html, /📘/);
  assert.match(html, /🎨/);
  assert.doesNotMatch(html, /data-app-icon/);
  const rows = html.split('<li').slice(1);
  assert.match(rows[0], /background-color:#ffd9c2/);
  assert.match(rows[1], /background-color:#c2e0ff/);
});

test('a card’s icon tile keeps its own colour through a save', () => {
  const html = drawn('link-card', {
    title: 'My channel',
    href: 'https://example.com',
    media: { type: 'icon', icon: '▶️', color: '#ffd9c2' },
  });
  assert.match(html, /background-color:#ffd9c2/);
});

test('the tick beside the name takes its own colour', () => {
  const html = drawn('creator-header', {
    name: 'Gui',
    verified: true,
    verifiedColor: '#1d9bf0',
  });
  // A plain mark since ui 0.23.0 (ui#295): screen readers skip it.
  assert.match(html, /<span aria-hidden="true" data-tick=""[^>]*color:#ffffff/);
});

test('agents see the new settings, and a colour that isn’t one is refused', () => {
  const props = (type: string) =>
    (
      sectionSettingsSchema(type) as {
        properties: Record<string, { enum?: string[]; items?: unknown }>;
      }
    ).properties;
  for (const type of ['link-list', 'link-card', 'featured-link']) {
    assert.deepEqual(
      [...(props(type).marker?.enum ?? [])].sort(),
      ['arrow', 'auto', 'external', 'none'],
      type
    );
  }
  assert.ok(props('link-list').iconColor);
  assert.ok(props('creator-header').verifiedColor);
  const item = JSON.stringify(props('link-list').links);
  assert.match(item, /"emoji"/);
  assert.match(item, /"iconColor"/);

  assert.deepEqual(
    settingsProblems('link-list', { marker: 'auto', iconColor: '#ffd9c2' }),
    []
  );
  assert.equal(settingsProblems('link-list', { marker: 'sideways' }).length, 1);
  assert.equal(
    settingsProblems('creator-header', { verifiedColor: 'url(x)' }).length,
    1
  );
});
