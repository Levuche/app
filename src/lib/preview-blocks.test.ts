// What the editor's preview draws while someone types: the words a moment
// later, a moved or removed section at once. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blocksToDraw } from './preview-blocks.ts';

const block = (id: string, props: object = {}, type = 'text-block') => ({
  id,
  type,
  props,
});
const a = block('a', { text: 'Hi' });
const b = block('b', { text: 'Bye' });

test('words typed in the settings show a moment later', () => {
  const later = [a, b];
  const now = [block('a', { text: 'Hi!' }), b];
  assert.equal(blocksToDraw(now, later), later);
  // Once React has caught up, both are the same list.
  assert.equal(blocksToDraw(now, now), now);
});

test('a section moved, added, removed or swapped shows at once', () => {
  const later = [a, b];
  for (const now of [
    [b, a],
    [a, b, block('c')],
    [a],
    [],
    [a, block('b', b.props, 'link-list')],
  ])
    assert.equal(blocksToDraw(now, later), now);
});

test('a move right after typing brings the typed words with it', () => {
  const typed = block('a', { text: 'Hi!' });
  const now = [b, typed];
  assert.equal(blocksToDraw(now, [a, b]), now);
  assert.equal(blocksToDraw(now, [a, b])[1], typed);
});

test('words typed on the page show at once, and only until drawn', () => {
  const props = { text: 'Typed on the page' };
  const typed = block('a', props);
  const now = [typed, b];
  const atOnce = { id: 'a', props };
  assert.equal(blocksToDraw(now, [a, b], atOnce), now);
  // Drawn since: typing in the settings waits its turn again.
  const next = [typed, block('b', { text: 'Bye!' })];
  assert.equal(blocksToDraw(next, now, atOnce), now);
  // The same section changed in its settings afterwards.
  const changed = [block('a', { text: 'Other' }), b];
  assert.equal(blocksToDraw(changed, now, atOnce), now);
  // The section it was typed in is gone.
  const other = [b];
  const otherLater = [b];
  assert.equal(blocksToDraw(other, otherLater, atOnce), otherLater);
});
