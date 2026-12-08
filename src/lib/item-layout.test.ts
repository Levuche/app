// A list section's old "to a row" count becomes the layout settings (#642).
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const { COLUMNS_TO_LAYOUT, withItemLayout } = await import('./item-layout.ts');
const { readyProps, savedProps } = await import('./blocks.ts');

test('it answers as ui does, for every section and count', () => {
  assert.deepEqual(COLUMNS_TO_LAYOUT, ui.COLUMNS_TO_LAYOUT);
  const types = [...Object.keys(ui.COLUMNS_TO_LAYOUT), 'stats-row', 'nope'];
  for (const type of types)
    for (const columns of [0, 1, 2, 3, 4, 5, 6, 9, 2.5, '3', null])
      for (const extra of [{}, { itemLayout: 'masonry' }, { perPhone: 2 }]) {
        const props = { items: [], columns, ...extra };
        assert.deepEqual(
          withItemLayout(type, props),
          ui.withItemLayout(type, props),
          `${type} ${String(columns)}`
        );
      }
});

test('a page saved with two quotes to a row draws as the same grid', () => {
  const saved = {
    items: [{ quote: 'Lovely.', name: 'Meera' }],
    columns: 2,
  };
  const { props, missing } = readyProps('testimonials', saved);
  assert.deepEqual(missing, []);
  assert.equal(props.itemLayout, 'grid');
  assert.equal(props.perPhone, 1);
  assert.equal(props.perTablet, 2);
  assert.equal(props.perComputer, 2);
  assert.equal('columns' in props, false);
});

test('saving keeps what an old count meant, and never the old count', () => {
  const kept = savedProps('image-grid', {
    images: [{ alt: 'One' }],
    columns: 4,
  });
  assert.equal(kept?.itemLayout, 'grid');
  assert.equal(kept?.perPhone, 3);
  assert.equal(kept?.perComputer, 4);
  assert.equal(kept && 'columns' in kept, false);
});
