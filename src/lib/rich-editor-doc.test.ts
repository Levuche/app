// The rich text editor's document and the text a field saves (app#1151).
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { editorColor, editorDocText, fromEditorDoc, toEditorDoc } =
  await import('./rich-editor-doc.ts');
const { isRichDocText, parseRichText } = await import('@levuche/ui');

test('markdown goes into the editor and comes back as the same markdown', () => {
  for (const markdown of [
    'Hello **bold** and *italic* and ~~old~~',
    'Two lines\nin one paragraph\n\nAnd another',
    '- one\n- [two](https://example.com)\n\n3. three\n4. four',
    'Stars \\* and \\_ kept',
  ]) {
    const text = editorDocText(toEditorDoc(markdown));
    assert.equal(isRichDocText(text), false, markdown);
    assert.deepEqual(parseRichText(text), parseRichText(markdown), markdown);
  }
  assert.equal(editorDocText(toEditorDoc('')), '');
});

test('what markdown can’t say is saved as a rich document', () => {
  const doc = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { lineStyle: 'title' },
        content: [{ type: 'text', text: 'A title' }],
      },
      {
        type: 'paragraph',
        attrs: { lineStyle: null },
        content: [
          { type: 'text', text: 'Plain ' },
          {
            type: 'text',
            text: 'styled',
            marks: [
              { type: 'bold' },
              { type: 'underline' },
              { type: 'highlight' },
              { type: 'link', attrs: { href: 'https://example.com' } },
              {
                type: 'textStyle',
                attrs: {
                  color: 'rgb(194, 65, 12)',
                  font: 'g:lora',
                  size: 'large',
                },
              },
            ],
          },
          { type: 'hardBreak' },
          { type: 'text', text: 'next line' },
        ],
      },
      { type: 'paragraph', attrs: { lineStyle: null } },
    ],
  } as const;
  const text = editorDocText(doc as never);
  assert.equal(isRichDocText(text), true);
  const blocks = parseRichText(text);
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks[0], {
    type: 'paragraph',
    style: 'title',
    lines: [[{ type: 'text', text: 'A title' }]],
  });
  assert.deepEqual(blocks[1], {
    type: 'paragraph',
    lines: [
      [
        { type: 'text', text: 'Plain ' },
        {
          type: 'link',
          href: 'https://example.com',
          children: [
            {
              type: 'font',
              font: 'g:lora',
              children: [
                {
                  type: 'size',
                  size: 'large',
                  children: [
                    {
                      type: 'color',
                      color: '#c2410c',
                      children: [
                        {
                          type: 'hl',
                          children: [
                            {
                              type: 'u',
                              children: [
                                {
                                  type: 'strong',
                                  children: [{ type: 'text', text: 'styled' }],
                                },
                              ],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
      [{ type: 'text', text: 'next line' }],
    ],
  });
  // And it goes back into the editor as it was.
  assert.deepEqual(fromEditorDoc(toEditorDoc(text)), blocks);
});

test('a line that would read as a list stays a line', () => {
  const doc = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: '- not a list' }],
      },
    ],
  };
  const text = editorDocText(doc as never);
  assert.deepEqual(parseRichText(text), [
    { type: 'paragraph', lines: [[{ type: 'text', text: '- not a list' }]] },
  ]);
});

test('colours are kept as #rrggbb, or dropped', () => {
  assert.equal(editorColor('#ABC'), '#aabbcc');
  assert.equal(editorColor('rgb(1, 2, 255)'), '#0102ff');
  assert.equal(editorColor('rgba(1, 2, 3, 1)'), '#010203');
  assert.equal(editorColor('rgba(1, 2, 3, 0.5)'), null);
  assert.equal(editorColor('red'), null);
  assert.equal(editorColor('rgb(300, 0, 0)'), null);
});
