// Numbers and colours the page can't use (#257). Run with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { blockProblems, readyProps, settingsProblems } =
  await import('./blocks.ts');

const quote = (more: Record<string, unknown> = {}) => ({
  quote: 'Best bread in town.',
  name: 'Asha',
  ...more,
});

test('publishing names a number out of range, inside a list item too', () => {
  assert.deepEqual(
    blockProblems('testimonials', {
      items: [quote(), quote({ rating: 7 })],
    }),
    ['“7” for stars in quote 2 won’t show. Use a whole number from 1 to 5.']
  );
  assert.deepEqual(blockProblems('spacer', { rows: 20 }), [
    '“20” for height won’t show. Use a whole number from 1 to 12.',
  ]);
});

test('a field that steps in whole numbers takes no fractions', () => {
  assert.deepEqual(blockProblems('spacer', { rows: 2.5 }), [
    '“2.5” for height won’t show. Use a whole number from 1 to 12.',
  ]);
  // The page leaves it out rather than draw half a row.
  assert.equal(readyProps('spacer', { rows: 2.5 }).props.rows, undefined);
  assert.equal(readyProps('spacer', { rows: 3 }).props.rows, 3);
  assert.deepEqual(blockProblems('spacer', { rows: 3 }), []);
});

test('publishing names a colour the page can’t use', () => {
  assert.deepEqual(
    blockProblems('qr-code', {
      value: 'https://riya.levuche.page',
      dark: 'blue-ish',
      light: '#ffffff',
    }),
    [
      '“blue-ish” for squares isn’t a colour a page can use. Use one such as #1a73e8.',
    ]
  );
  assert.deepEqual(
    blockProblems('qr-code', {
      value: 'https://riya.levuche.page',
      dark: 'rgb(20, 20, 20)',
    }),
    []
  );
});

test('the agent’s checks look inside list items and at whole numbers', () => {
  assert.deepEqual(
    settingsProblems('testimonials', {
      items: [quote({ rating: 7 }), quote({ rating: 4 })],
    }),
    [
      'Item 1 of “items”: “rating” (Stars) doesn’t fit: use a whole number from 1 to 5.',
    ]
  );
  assert.deepEqual(settingsProblems('spacer', { rows: 2.5 }), [
    '“rows” (Height) doesn’t fit: use a whole number from 1 to 12.',
  ]);
  // An empty part changes nothing on the page, so it's no problem.
  assert.deepEqual(
    settingsProblems('testimonials', { items: [quote({ detail: '' })] }),
    []
  );
});
