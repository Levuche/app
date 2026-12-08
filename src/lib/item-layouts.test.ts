// A section saved with ui's retired `columns` setting (before Levuche/ui's
// item layouts) draws as the same grid, shows that grid in the editor and
// keeps it when it's next saved.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { readyProps, savedProps, withSavedLayouts } =
  await import('./blocks.ts');

const quotes = [{ quote: 'Made up words.', name: 'A made up name' }];

test('a saved columns setting draws as the same grid', () => {
  const { props } = readyProps('testimonials', { quotes, columns: 3 });
  assert.equal(props.itemLayout, 'grid');
  assert.equal(props.perComputer, 3);
  assert.equal('columns' in props, false);
});

test('saving a section with columns keeps its grid', () => {
  const saved = savedProps('testimonials', { quotes, columns: 2 });
  assert.ok(saved);
  assert.equal(saved.itemLayout, 'grid');
  assert.equal(saved.perComputer, 2);
  assert.equal('columns' in saved, false);
});

test('an item layout already chosen wins over a leftover columns', () => {
  const saved = savedProps('testimonials', {
    quotes,
    columns: 2,
    itemLayout: 'carousel',
  });
  assert.equal(saved?.itemLayout, 'carousel');
});

test('the editor reads saved sections the same way', () => {
  const [one, other] = withSavedLayouts<{
    id: string;
    type: string;
    props: Record<string, unknown>;
  }>([
    { id: 'a', type: 'image-grid', props: { columns: 4 } },
    { id: 'b', type: 'text', props: { columns: 4 } },
  ]);
  assert.equal(one.props.itemLayout, 'grid');
  assert.deepEqual(other.props, { columns: 4 });
});
