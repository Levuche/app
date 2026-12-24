// A long section stays quick to type in: what's folded or closed in its
// settings isn't drawn until it's opened, and a part picked on the page
// opens what's folded around its setting. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SettingField } from '@levuche/ui';
import '../../test/load-app.ts';

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { SettingsFields } = await import('../settings-fields.tsx');
const { AskedSetting } = await import('./asked.ts');
const { WhileOpen } = await import('../while-open.tsx');
const { FontPicker } = await import('../font-picker.tsx');

const LINKS: SettingField[] = [
  {
    name: 'links',
    label: 'Links',
    type: 'list',
    itemLabel: 'Link',
    fields: [
      { name: 'label', label: 'Title', type: 'text' },
      {
        name: 'badge',
        label: 'Badge',
        type: 'group',
        fields: [{ name: 'words', label: 'Words', type: 'text' }],
      },
    ],
  },
] as SettingField[];
const links = [
  { label: 'Cakes', badge: { words: 'New' } },
  { label: 'Bread' },
  { label: 'Tea', badge: { words: 'Hot' } },
];

const draw = (path?: string, fields = LINKS, values: object = { links }) =>
  renderToStaticMarkup(
    createElement(
      AskedSetting.Provider,
      { value: path === undefined ? null : { section: 'a', path } },
      createElement(SettingsFields, {
        fields,
        values: values as Record<string, unknown>,
        onChange: () => {},
      })
    )
  );
/** The settings drawn, by path. */
const drawn = (html: string) =>
  [...html.matchAll(/data-setting="([^"]*)"/g)].map((match) => match[1]);
const openCount = (html: string) =>
  (html.match(/<details[^>]* open=""/g) ?? []).length;

test('a folded list shows each item’s line and none of its settings', () => {
  const html = draw();
  for (const words of ['Cakes', 'Bread', 'Tea'])
    assert.ok(html.includes(words));
  assert.deepEqual(drawn(html), ['links', 'links.0', 'links.1', 'links.2']);
  assert.equal(openCount(html), 0);
  assert.ok(!html.includes('<input'));
});

test('a part picked on the page opens the item its setting is in', () => {
  const html = draw('links.2.label');
  assert.ok(drawn(html).includes('links.2.label'));
  assert.ok(!drawn(html).includes('links.0.label'));
  assert.equal(openCount(html), 1);
  // The whole item, or a part of it with no setting of its own.
  assert.ok(drawn(draw('links.1')).includes('links.1.label'));
  assert.ok(drawn(draw('links.1.icon')).includes('links.1.label'));
  // The list itself opens its first item, whose box gets the keyboard.
  assert.ok(drawn(draw('links')).includes('links.0.label'));
});

test('and the group inside that item, to any depth', () => {
  const html = draw('links.2.badge.words');
  assert.ok(drawn(html).includes('links.2.badge.words'));
  assert.equal(openCount(html), 2);
});

test('a part of another setting opens nothing', () => {
  for (const path of ['title', 'linksMore.1', ''])
    assert.equal(openCount(draw(path)), 0, path);
  assert.equal(openCount(draw('links.0.label', LINKS, { links: [] })), 0);
});

test('a folded FAQ starts no rich text editor for its answers', () => {
  const faq = [
    {
      name: 'items',
      label: 'Questions',
      type: 'list',
      itemLabel: 'Question',
      fields: [
        { name: 'answer', label: 'Answer', type: 'longText', rich: true },
      ],
    },
  ] as unknown as SettingField[];
  const items = [{ answer: 'Yes' }, { answer: 'No' }];
  assert.ok(!draw(undefined, faq, { items }).includes('data-rich-editor'));
  const open = drawn(draw('items.1.answer', faq, { items }));
  assert.ok(open.includes('items.1.answer'));
  assert.ok(!open.includes('items.0.answer'));
});

test('a closed font picker draws its button and no list of fonts', () => {
  const html = renderToStaticMarkup(
    createElement(FontPicker, {
      label: 'Headings',
      value: null,
      onChange: () => {},
      onPair: () => {},
    })
  );
  assert.ok(html.includes('data-font-picker="Headings"'));
  assert.ok(!html.includes('data-font-option'));
  assert.ok(!html.includes('data-font-pair='));
});

test('WhileOpen draws what it holds only once it’s open', () => {
  const at = (open: boolean) =>
    renderToStaticMarkup(
      createElement(WhileOpen, { open, children: 'Inside' })
    );
  assert.equal(at(false), '');
  assert.equal(at(true), 'Inside');
});
