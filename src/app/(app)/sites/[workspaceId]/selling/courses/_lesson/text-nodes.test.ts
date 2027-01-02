// The lesson text box's own nodes take every document we keep, and a table
// can grow and shrink. No browser: the schema and its commands alone.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../../../../../../test/load-app.ts';
import type { EditorNode } from '@/lib/rich-editor-doc';

const { getSchema } = await import('@tiptap/core');
const { EditorState, TextSelection } = await import('@tiptap/pm/state');
const { addColumnAfter, addRowAfter, deleteRow } =
  await import('@tiptap/pm/tables');
const { lessonBlocks, lessonDocText, toLessonDoc } =
  await import('@/lib/courses/builder/lesson-doc');
const { TEXT_NODES } = await import('./text-nodes.ts');

const t = (text: string) => ({ type: 'text', text });
const KEPT = JSON.stringify({
  v: 1,
  blocks: [
    { type: 'heading', level: 3, line: [t('Tools')] },
    { type: 'paragraph', lines: [[{ type: 'code', children: [t('x')] }]] },
    { type: 'list', ordered: false, start: 1, items: [[t('a')], [t('b')]] },
    { type: 'quote', lines: [[t('Slowly.')]] },
    { type: 'callout', tone: 'tip', lines: [[t('Cold water.')]] },
    { type: 'code', code: 'a\n  b' },
    {
      type: 'table',
      head: [[t('Flour')], [t('Water')]],
      rows: [[[t('500')], []]],
      align: ['start', 'center'],
    },
  ],
});
const schema = getSchema(TEXT_NODES);

test('every kind of block fits the text box and comes out unchanged', () => {
  const doc = schema.nodeFromJSON(toLessonDoc(KEPT));
  doc.check();
  assert.deepEqual(
    lessonBlocks(lessonDocText(doc.toJSON() as EditorNode)),
    lessonBlocks(KEPT)
  );
});

test('a table gets a row and a column where the cursor is, and loses one', () => {
  const doc = schema.nodeFromJSON(toLessonDoc(KEPT));
  let inside = 0;
  doc.descendants((node, pos) => {
    if (node.isText && node.text === '500') inside = pos;
  });
  let state = EditorState.create({
    doc,
    selection: TextSelection.create(doc, inside),
  });
  const run = (command: typeof addRowAfter) =>
    assert.ok(command(state, (next) => (state = state.apply(next))));
  const table = () => {
    const last = lessonBlocks(
      lessonDocText(state.doc.toJSON() as EditorNode)
    ).at(-1);
    return last?.type === 'table' ? [last.head.length, last.rows.length] : null;
  };
  assert.deepEqual(table(), [2, 1]);
  run(addRowAfter);
  run(addColumnAfter);
  state.doc.check();
  assert.deepEqual(table(), [3, 2]);
  run(deleteRow);
  assert.deepEqual(table(), [3, 1]);
});
