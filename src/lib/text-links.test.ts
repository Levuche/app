// Links written inside a text section (#258). Run with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { blockProblems, linkAddresses, textLinks } = await import('./blocks.ts');

const text = (words: string) => ({ text: words });

test('links written in a text section are listed with the section’s links', () => {
  assert.deepEqual(
    linkAddresses(
      'text-block',
      text(
        'Order on **[the shop](https://shop.example.com/cakes)**.\n\n- Read more at https://blog.example.com.'
      )
    ),
    ['https://shop.example.com/cakes', 'https://blog.example.com']
  );
  assert.deepEqual(
    linkAddresses('text-block', text('[Claim](https://evil.example)')),
    ['https://evil.example']
  );
  // A policy page's text is formatted the same way.
  assert.deepEqual(
    textLinks('creator-policy', {
      title: 'Refunds',
      text: '## Asking\n\nWrite to [me](mailto:riya@example.com).',
    }),
    ['mailto:riya@example.com']
  );
  // Plain words have none, and other sections' text isn't read as links.
  assert.deepEqual(
    textLinks('text-block', text('Fresh bread on Saturdays')),
    []
  );
  assert.deepEqual(
    textLinks('section-heading', {
      title: 'Hi',
      detail: '[a](https://x.example)',
    }),
    []
  );
});

test('a written link that won’t open needs a fix, in plain words', () => {
  assert.deepEqual(blockProblems('text-block', text('[shop](example.com)')), [
    'The link to “example.com” in your text won’t open. Start it with https://.',
  ]);
  assert.deepEqual(
    blockProblems('text-block', text('Write to [me](riya@example.com)')),
    [
      'The link to “riya@example.com” in your text won’t open. Put mailto: in front of it.',
    ]
  );
  // One message for the same address written twice.
  assert.equal(
    blockProblems('text-block', text('[a](example.com) and [b](example.com)'))
      .length,
    1
  );
});

test('links that open need nothing', () => {
  assert.deepEqual(
    blockProblems(
      'text-block',
      text(
        '[shop](https://shop.example.com), [mail](mailto:riya@example.com), [top](#top) and https://example.com'
      )
    ),
    []
  );
});
