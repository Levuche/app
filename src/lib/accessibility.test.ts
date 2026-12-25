// What on a page may be hard to read or use (#734): the list in the editor
// and on Publish. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import type { SiteSnapshot } from './db.ts';

const { accessibilityNotes, draftAccessibility, settingHref } =
  await import('./accessibility.ts');
const { readDesign } = await import('./design.ts');
const { publishProblems } = await import('./publish.ts');

const design = readDesign({ colors: { bg: '#ffffff', text: '#111111' } });
const picture = 'https://x.test/a.png';
const social = {
  id: 's1',
  type: 'social-card',
  props: {
    platform: 'instagram',
    handle: 'mia',
    tile: '2x2',
    pictures: [{ src: picture, alt: 'A blue mug' }, { src: picture }],
  },
};

test('a picture with no words beside it is listed, with its setting', () => {
  const [note, ...rest] = accessibilityNotes([social], design);
  assert.equal(rest.length, 0);
  assert.equal(note.kind, 'picture');
  assert.equal(note.blockId, 's1');
  assert.equal(note.setting, 'pictures.1.alt');
  assert.match(note.what, /^Picture 2 has no description/);
  assert.equal(
    settingHref('w1', note),
    '/sites/w1/edit?block=s1&setting=pictures.1.alt'
  );
});

test('a picture beside its title is not, since the title says it', () => {
  const card = {
    id: 'c1',
    type: 'link-card',
    props: { title: 'Shop', href: 'https://x.test', image: picture },
  };
  assert.deepEqual(accessibilityNotes([card], design), []);
});

test('a section’s own colours that are too faint name the colour to change', () => {
  const block = {
    id: 't1',
    type: 'text-block',
    props: { text: 'Hello', colors: { text: '#dddddd', surface: '#ffffff' } },
  };
  const notes = accessibilityNotes([block], design);
  assert.ok(notes.length > 0);
  // One line for each colour, though it fails in several places.
  assert.equal(new Set(notes.map((note) => note.setting)).size, notes.length);
  const text = notes.find((note) => note.setting === 'colors.text');
  assert.equal(text?.kind, 'colour');
  assert.match(
    text!.what,
    /to 1, and .*needs? 4\.5 to 1\. #[0-9a-f]{6} would work\.$/i
  );
  // The page's own colours are the page's to fix (designProblems).
  assert.deepEqual(
    accessibilityNotes([{ ...block, props: { text: 'Hello' } }], design),
    []
  );
  // On a page that follows the device, each says which mode.
  const auto = readDesign({ scheme: 'auto' });
  for (const note of accessibilityNotes([block], auto))
    assert.match(note.what, /in (light|dark) mode/);
});

test('a style that hides the keyboard’s outline is listed, page and section', () => {
  const css = 'a { outline: none }';
  const notes = accessibilityNotes(
    [{ id: 't1', type: 'text-block', props: { text: 'Hi', customCss: css } }],
    readDesign({ customCss: css })
  );
  assert.deepEqual(
    notes.map(({ kind, blockId, setting }) => [kind, blockId, setting]),
    [
      ['outline', 't1', 'customCss'],
      ['outline', null, 'customCss'],
    ]
  );
  assert.equal(
    settingHref('w1', notes[1]),
    '/sites/w1/edit?tab=design&setting=customCss'
  );
});

test('the draft’s list names the page where there are several, and stops nothing', () => {
  const page = (id: string, title: string) => ({
    id,
    path: id === 'p1' ? '' : id,
    title,
    frame: 'column' as const,
    hidden: false,
    layouts: {},
    blocks: [{ ...social, id: `${id}-s` }],
  });
  const one: SiteSnapshot = { theme: {}, pages: [page('p1', 'Home')] };
  assert.equal(draftAccessibility(one).length, 1);
  assert.equal('page' in draftAccessibility(one)[0], false);
  assert.deepEqual(publishProblems(one), []);
  const two = { ...one, pages: [...one.pages, page('p2', 'Shop')] };
  assert.deepEqual(
    draftAccessibility(two).map((note) => note.page?.title),
    ['Home', 'Shop']
  );
});

test('sections with nothing saved, or unknown ones, are read with care', () => {
  for (const props of [undefined, null, 'x', [], { colors: 'red' }])
    assert.deepEqual(
      accessibilityNotes([{ id: 'x', type: 'text-block', props }], design),
      []
    );
  assert.deepEqual(
    accessibilityNotes([{ id: 'x', type: 'nope', props: {} }], design),
    []
  );
});
