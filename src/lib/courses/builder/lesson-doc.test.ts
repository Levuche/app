// A lesson's text, to the editor and back, with nothing lost.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../../test/load-ui.ts';
import type { LessonBlock } from './lesson-doc.ts';

const { fromLessonDoc, lessonBlocks, lessonDocText, lessonWords, toLessonDoc } =
  await import('./lesson-doc.ts');

const t = (text: string) => ({ type: 'text' as const, text });
const ALL: LessonBlock[] = [
  { type: 'heading', level: 2, line: [t('Your first loaf')] },
  {
    type: 'paragraph',
    lines: [
      [t('Mix '), { type: 'strong', children: [t('flour')] }, t(' and salt.')],
      [{ type: 'link', href: 'https://example.com/', children: [t('More')] }],
    ],
  },
  { type: 'list', ordered: true, start: 3, items: [[t('Fold')], [t('Rest')]] },
  { type: 'quote', lines: [[t('Bread takes time.')], [t('Always.')]] },
  { type: 'callout', tone: 'warning', lines: [[t('The pan is hot.')]] },
  { type: 'code', code: 'flour = 500\n  salt = 10', language: 'python' },
  {
    type: 'table',
    head: [[t('Flour')], [t('Water')]],
    rows: [
      [[t('500 g')], []],
      [[], [t('350 g')]],
    ],
    align: ['start', 'end'],
  },
];

test('every kind of block comes back as it went in', () => {
  const kept = JSON.stringify({ v: 1, blocks: ALL });
  assert.deepEqual(lessonBlocks(kept), ALL);
  const doc = toLessonDoc(kept);
  assert.deepEqual(fromLessonDoc(doc), ALL);
  assert.equal(lessonDocText(doc), kept);
});

test('plain words stay plain text', () => {
  for (const text of [
    'Hello.\nSecond line.\n\nAnother paragraph.',
    '## Title\n\n- one\n- two',
    'A *word* and **two** ~~three~~.',
  ])
    assert.equal(lessonDocText(toLessonDoc(text)), text);
  assert.equal(lessonDocText(toLessonDoc('')), '');
  assert.equal(
    lessonDocText({ type: 'doc', content: [{ type: 'paragraph' }] }),
    ''
  );
});

test('words that look like a mark stay words', () => {
  for (const words of [
    '> not a quote',
    '| not | a table |',
    'a `tick',
    '- not a list',
    '## no title',
    '{"v":1}',
  ]) {
    const kept = lessonDocText({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: words }] },
      ],
    });
    assert.deepEqual(
      fromLessonDoc(toLessonDoc(kept)),
      [{ type: 'paragraph', lines: [[t(words)]] }],
      words
    );
  }
});

test('an empty table is nothing, a pasted wide cell keeps its columns', () => {
  const cellOf = (words: string, attrs = {}) => ({
    type: 'tableCell',
    attrs,
    content: [
      {
        type: 'paragraph',
        ...(words ? { content: [{ type: 'text', text: words }] } : {}),
      },
    ],
  });
  const table = (...rows: object[][]) => ({
    type: 'doc',
    content: [
      {
        type: 'table',
        content: rows.map((content) => ({ type: 'tableRow', content })),
      },
    ],
  });
  assert.equal(lessonDocText(table([cellOf('')], [cellOf(' ')]) as never), '');
  const [wide] = fromLessonDoc(
    table(
      [cellOf('a'), cellOf('b'), cellOf('c')],
      [cellOf('x', { colspan: 2 }), cellOf('y')]
    ) as never
  );
  assert.deepEqual(wide.type === 'table' && wide.rows, [
    [[t('x')], [], [t('y')]],
  ]);
});

test('rubbish in a document is left out, never an error', () => {
  const kept = JSON.stringify({
    v: 1,
    blocks: [
      null,
      { type: 'film' },
      { type: 'paragraph', lines: [[{ type: 'blink', children: [t('a')] }]] },
      { type: 'table', head: 'x' },
    ],
  });
  assert.deepEqual(lessonBlocks(kept), [
    { type: 'paragraph', lines: [[t('a')]] },
  ]);
});

test('its plain words, for a list', () => {
  assert.equal(
    lessonWords(JSON.stringify({ v: 1, blocks: [ALL[0], ALL[6]] })),
    'Your first loaf\n\nFlour, Water\n500 g\n350 g'
  );
});
