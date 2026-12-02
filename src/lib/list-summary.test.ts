// How a folded list item is named, and how items move (#180). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { listItemSummary, moveItem, openAfterMove, shortLink } =
  await import('./list-summary.ts');

type Field = import('@levuche/ui').SettingField;

const link: Field[] = [
  { name: 'label', label: 'Title', type: 'text', required: true },
  { name: 'href', label: 'Address', type: 'link', required: true },
  { name: 'detail', label: 'Line under the title', type: 'text' },
];

test('a link is named by its title, with its address under it', () => {
  assert.deepEqual(
    listItemSummary(
      link,
      { label: 'Order a cake', href: 'https://www.example.com/cakes/' },
      'Link 1'
    ),
    { title: 'Order a cake', detail: 'example.com/cakes' }
  );
});

test('with no words, the address is the name; with nothing, the fallback', () => {
  assert.deepEqual(
    listItemSummary(link, { href: 'https://example.com' }, 'Link 2'),
    { title: 'example.com', detail: undefined }
  );
  assert.deepEqual(listItemSummary(link, {}, 'Link 3'), {
    title: 'Link 3',
    detail: undefined,
  });
  assert.deepEqual(listItemSummary(link, '  ', 'Link 4'), {
    title: 'Link 4',
    detail: undefined,
  });
});

test('a choice reads in its option’s words', () => {
  const store: Field[] = [
    {
      name: 'store',
      label: 'Store',
      type: 'choice',
      options: ['apple', 'google'],
      optionLabels: { apple: 'App Store', google: 'Google Play' },
    },
    { name: 'href', label: 'Address', type: 'link' },
  ];
  assert.deepEqual(
    listItemSummary(
      store,
      { store: 'google', href: 'https://play.example' },
      'Store 1'
    ),
    { title: 'play.example', detail: 'Google Play' }
  );
});

test('moving an item keeps the open one open', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.equal(openAfterMove(2, 2, 0), 0);
  assert.equal(openAfterMove(0, 2, 0), 1);
  assert.equal(openAfterMove(1, 0, 2), 0);
  assert.equal(openAfterMove(null, 0, 1), null);
  assert.equal(shortLink('mailto:hi@example.com'), 'hi@example.com');
});

test('a folded group says what it holds', async () => {
  const { groupSummary } = await import('./list-summary.ts');
  const contact: Field[] = [
    { name: 'name', label: 'Name', type: 'text' },
    { name: 'email', label: 'Email', type: 'text' },
    { name: 'phone', label: 'Phone', type: 'text' },
  ];
  assert.equal(groupSummary(contact, undefined), 'Not set');
  assert.equal(groupSummary(contact, { name: 'Asha Rao' }), 'Asha Rao');
  assert.equal(
    groupSummary(contact, { name: 'Asha Rao', email: 'a@b.c', phone: '1' }),
    'Asha Rao · 2 more set'
  );
  assert.equal(
    groupSummary([{ name: 'on', label: 'On', type: 'toggle' }], { on: true }),
    '1 set'
  );
});
