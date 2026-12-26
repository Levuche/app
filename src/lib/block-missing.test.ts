// The editor's stand-in for a section that isn't ready names the part still
// empty (#294). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  blockProblems,
  missingInWords,
  missingParts,
  newBlockProps,
  readyProps,
} = await import('./blocks.ts');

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

test('an App badges store left on Auto is read from its link (#518)', () => {
  const props = {
    apps: [
      { href: 'https://apps.apple.com/app/id284882215' },
      { href: 'https://play.google.com/store/apps/details?id=a.b' },
    ],
  };
  assert.deepEqual(blockProblems('app-badges', props), []);
  const { props: ready, missing } = readyProps('app-badges', props);
  assert.deepEqual(missing, []);
  assert.deepEqual(
    (ready.apps as { store: string }[]).map((app) => app.store),
    ['app-store', 'google-play']
  );
  // Another address still asks for the store.
  assert.ok(
    blockProblems('app-badges', { apps: [{ href: 'https://example.com/a' }] })
      .length > 0
  );
});

test('the line in the editor keeps the names in what’s missing', () => {
  assert.equal(
    missingInWords(['The contributions from GitHub']),
    'the contributions from GitHub'
  );
  assert.equal(
    missingInWords(['Who said it to quote 1', 'Links']),
    'who said it to quote 1 and links'
  );
});
