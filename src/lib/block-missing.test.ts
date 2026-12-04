// The editor's stand-in for a section that isn't ready names the part still
// empty (#294). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { missingParts, newBlockProps } = await import('./blocks.ts');

const words = (type: string, props: unknown) =>
  missingParts(type, props).join(' and ').toLowerCase();

test('a quote with no name asks for who said it, not for quotes (#294)', () => {
  assert.equal(
    words('testimonials', { items: [{ quote: 'Lovely work' }] }),
    'who said it to quote 1'
  );
});

test('a name with no quote asks for the quote', () => {
  assert.equal(
    words('testimonials', { items: [{ name: 'Asha' }] }),
    'quote to quote 1'
  );
});

test('the started item is named by its place, past empty ones', () => {
  assert.equal(
    words('testimonials', { items: [{ quote: '' }, { name: 'Asha' }] }),
    'quote to quote 2'
  );
});

test('a list nobody has started asks for the list', () => {
  assert.equal(words('testimonials', { items: [] }), 'quotes');
  assert.equal(words('testimonials', { items: [{ quote: '' }] }), 'quotes');
});

test('one finished quote is enough, an unfinished one beside it waits', () => {
  assert.deepEqual(
    missingParts('testimonials', {
      items: [{ quote: 'Lovely work', name: 'Asha' }, { quote: 'Half' }],
    }),
    []
  );
});

test('a new section of each kind names its parts the same as before', async () => {
  const { EDITOR_BLOCKS, readyProps } = await import('./blocks.ts');
  for (const type of EDITOR_BLOCKS) {
    const props = newBlockProps(type);
    assert.deepEqual(
      missingParts(type, props),
      readyProps(type, props).missing,
      type
    );
  }
});
