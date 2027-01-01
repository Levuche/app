/*
 * A lesson's text in its editor (docs/COURSES.md, "The builder"): between
 * what is kept, @levuche/ui's rich text with headings, tables, quotes, code
 * and boxed remarks, and the editor's own document (Tiptap). Kept as
 * markdown where markdown says just the same, else as a rich document.
 * Plain functions: they run in a test with no browser.
 *
 * It reads a rich document itself, and not through @levuche/ui: a version
 * from before lessons would leave tables and quotes out, and the next save
 * would lose them.
 */
import { parseRichText, type RichTextOptions } from '@levuche/ui';
import { type EditorNode, markdownRuns } from '../../rich-editor-doc.ts';

export const CALLOUTS = ['note', 'tip', 'warning'] as const;
export type Callout = (typeof CALLOUTS)[number];
/** More can't be read on any screen; @levuche/ui draws no more either. */
export const COLUMNS_MAX = 12;

type MarkName = 'strong' | 'em' | 'del' | 'u' | 'hl' | 'code';
export type Run =
  | { type: 'text'; text: string }
  | { type: MarkName; children: Run[] }
  | { type: 'link'; href: string; children: Run[] };
type Line = Run[];
type Align = 'start' | 'center' | 'end';
export type LessonBlock =
  | { type: 'paragraph'; lines: Line[] }
  | { type: 'heading'; level: 2 | 3; line: Line }
  | { type: 'list'; ordered: boolean; start: number; items: Line[] }
  | { type: 'quote'; lines: Line[] }
  | { type: 'callout'; tone: Callout; lines: Line[] }
  | { type: 'code'; code: string; language?: string }
  | { type: 'table'; head: Line[]; rows: Line[][]; align: Align[] };

const MARKS: Record<MarkName, string> = {
  strong: 'bold',
  em: 'italic',
  del: 'strike',
  u: 'underline',
  hl: 'highlight',
  code: 'code',
};
type Fields = Record<string, unknown>;
const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Runs, each mark once around the words; a look lessons don't have goes. */
function runs(value: unknown, deep = 0): Line {
  return list(value).flatMap((one): Line => {
    if (!isRecord(one)) return [];
    if (one.type === 'text')
      return typeof one.text === 'string' && one.text
        ? [{ type: 'text', text: one.text.replace(/[\r\n]+/g, ' ') }]
        : [];
    if (deep > 12) return [];
    const children = runs(one.children, deep + 1);
    if (!children.length) return [];
    if (one.type === 'link' && typeof one.href === 'string')
      return [{ type: 'link', href: one.href, children }];
    return Object.hasOwn(MARKS, String(one.type))
      ? [{ type: one.type as MarkName, children }]
      : children;
  });
}
const lines = (value: unknown): Line[] =>
  list(value)
    .map((one) => runs(one))
    .filter((line) => line.length > 0);

function block(value: unknown): LessonBlock[] {
  if (!isRecord(value)) return [];
  const { type } = value;
  if (type === 'paragraph' || type === 'quote') {
    const all = lines(value.lines);
    return all.length ? [{ type, lines: all }] : [];
  }
  if (type === 'callout') {
    const all = lines(value.lines);
    const tone = CALLOUTS.find((one) => one === value.tone) ?? 'note';
    return all.length ? [{ type, tone, lines: all }] : [];
  }
  if (type === 'heading') {
    const line = runs(value.line);
    return line.length
      ? [{ type, level: value.level === 3 ? 3 : 2, line }]
      : [];
  }
  if (type === 'list') {
    const items = lines(value.items);
    const start = Number(value.start);
    return items.length
      ? [
          {
            type,
            ordered: value.ordered === true,
            start: Number.isSafeInteger(start) && start >= 0 ? start : 1,
            items,
          },
        ]
      : [];
  }
  if (type === 'code')
    return typeof value.code === 'string' && value.code.trim()
      ? [
          {
            type,
            code: value.code.replace(/\r\n?/g, '\n'),
            ...(typeof value.language === 'string' && value.language
              ? { language: value.language }
              : {}),
          },
        ]
      : [];
  if (type === 'table') {
    const head = list(value.head)
      .slice(0, COLUMNS_MAX)
      .map((cell) => runs(cell));
    if (!head.length) return [];
    const row = (cells: unknown) => head.map((_, i) => runs(list(cells)[i]));
    return [
      {
        type,
        head,
        rows: list(value.rows).map(row),
        align: head.map((_, i) => {
          const given = list(value.align)[i];
          return given === 'center' || given === 'end' ? given : 'start';
        }),
      },
    ];
  }
  return [];
}

/** As the learner's page reads it. An older @levuche/ui knows no `lesson`. */
const READ = {
  headings: true,
  lesson: true,
  maxLength: 100_000,
} as RichTextOptions;

/** What is kept, as blocks. */
export function lessonBlocks(text: string): LessonBlock[] {
  if (text.startsWith('{"v":'))
    try {
      const doc: unknown = JSON.parse(text);
      if (isRecord(doc) && doc.v === 1 && Array.isArray(doc.blocks))
        return doc.blocks.flatMap(block);
    } catch {
      // Words that only look like a document.
    }
  return (parseRichText(text, READ) as unknown[]).flatMap(block);
}

/* ------------------------------------------------- the editor's document */

function textNodes(line: Line, marks: EditorNode['marks'] = []): EditorNode[] {
  return line.flatMap((one): EditorNode[] => {
    if (one.type === 'text')
      return [
        { type: 'text', text: one.text, ...(marks.length ? { marks } : {}) },
      ];
    const mark = (
      one.type === 'link'
        ? { type: 'link', attrs: { href: one.href } }
        : { type: MARKS[one.type] }
    ) as NonNullable<EditorNode['marks']>[number];
    return textNodes(
      one.children,
      marks.some((other) => other.type === mark.type) ? marks : [...marks, mark]
    );
  });
}
const paragraph = (all: readonly Line[]): EditorNode => {
  const content = all.flatMap((line, i) => [
    ...(i ? [{ type: 'hardBreak' }] : []),
    ...textNodes(line),
  ]);
  return { type: 'paragraph', ...(content.length ? { content } : {}) };
};
const cell =
  (type: string, align: Align) =>
  (line: Line): EditorNode => ({
    type,
    attrs: { align },
    content: [paragraph([line])],
  });

/** What is kept, for the editor to start with. */
export function toLessonDoc(text: string): EditorNode {
  const content = lessonBlocks(text).map((one): EditorNode => {
    switch (one.type) {
      case 'paragraph':
        return paragraph(one.lines);
      case 'heading':
        return {
          type: 'heading',
          attrs: { level: one.level },
          content: textNodes(one.line),
        };
      case 'list':
        return {
          type: one.ordered ? 'orderedList' : 'bulletList',
          ...(one.ordered ? { attrs: { start: one.start } } : {}),
          content: one.items.map((item) => ({
            type: 'listItem',
            content: [paragraph([item])],
          })),
        };
      case 'quote':
        return {
          type: 'quote',
          content: one.lines.map((line) => paragraph([line])),
        };
      case 'callout':
        return {
          type: 'callout',
          attrs: { tone: one.tone },
          content: one.lines.map((line) => paragraph([line])),
        };
      case 'code':
        return {
          type: 'codeBlock',
          attrs: { language: one.language ?? null },
          content: [{ type: 'text', text: one.code }],
        };
      case 'table':
        return {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: one.head.map((line, i) =>
                cell('tableHeader', one.align[i])(line)
              ),
            },
            ...one.rows.map((row) => ({
              type: 'tableRow',
              content: row.map((line, i) =>
                cell('tableCell', one.align[i])(line)
              ),
            })),
          ],
        };
    }
  });
  return { type: 'doc', content: content.length ? content : [paragraph([])] };
}

const NAMES = Object.fromEntries(
  Object.entries(MARKS).map(([name, editor]) => [editor, name])
) as Record<string, MarkName>;

function runOf(node: EditorNode): Run | null {
  if (!node.text) return null;
  let run: Run = { type: 'text', text: node.text };
  const marks = node.marks ?? [];
  // Always the same way round, innermost first.
  for (const name of Object.values(MARKS))
    if (marks.some((mark) => mark.type === name))
      run = { type: NAMES[name], children: [run] };
  const link = marks.find((mark) => mark.type === 'link');
  const href = link && 'attrs' in link && (link.attrs as Fields).href;
  return href ? { type: 'link', href: String(href), children: [run] } : run;
}
function linesIn(node: EditorNode): Line[] {
  const all: Line[] = [[]];
  for (const child of node.content ?? [])
    if (child.type === 'hardBreak') all.push([]);
    else {
      const run = runOf(child);
      if (run) all.at(-1)!.push(run);
    }
  return all.filter((line) => line.length > 0);
}
/** All in it on one line, for a cell or a line of a list. */
const oneLine = (node: EditorNode): Line =>
  (node.content ?? [])
    .flatMap(linesIn)
    .flatMap((line, i) =>
      i ? [{ type: 'text' as const, text: ' ' }, ...line] : line
    );
const wordsIn = (node: EditorNode): string =>
  node.text ?? (node.content ?? []).map(wordsIn).join('');

/** The editor's document as blocks; what is empty is left out. */
export function fromLessonDoc(doc: EditorNode): LessonBlock[] {
  return (doc.content ?? []).flatMap((node): LessonBlock[] => {
    const inside = node.content ?? [];
    const { attrs = {} } = node;
    switch (node.type) {
      case 'paragraph':
        return block({ type: 'paragraph', lines: linesIn(node) });
      case 'heading':
        return block({
          type: 'heading',
          level: attrs.level,
          line: linesIn(node).flat(),
        });
      case 'bulletList':
      case 'orderedList':
        return block({
          type: 'list',
          ordered: node.type === 'orderedList',
          start: attrs.start ?? 1,
          items: inside.map(oneLine),
        });
      case 'quote':
      case 'callout':
        return block({
          type: node.type,
          tone: attrs.tone,
          lines: inside.flatMap(linesIn),
        });
      case 'codeBlock':
        return block({
          type: 'code',
          code: wordsIn(node),
          language: attrs.language,
        });
      case 'table': {
        const rows = inside.map((row) => row.content ?? []);
        if (!rows.some((row) => row.some((one) => wordsIn(one).trim())))
          return [];
        const [head = [], ...rest] = rows.map((row) =>
          // A pasted cell over several columns keeps the others in line.
          row.flatMap((one) => [
            oneLine(one),
            ...Array.from(
              { length: Math.max(0, Number(one.attrs?.colspan ?? 1) - 1) },
              (): Line => []
            ),
          ])
        );
        return block({
          type: 'table',
          head,
          rows: rest,
          align: (rows[0] ?? []).map((one) => one.attrs?.align),
        });
      }
      default:
        return [];
    }
  });
}

/** What markdown would read as something else, or an older page as words. */
const LESSON_MARKS = /`|^\s{0,3}>|^\s*\|/m;

function markdownOf(blocks: readonly LessonBlock[]): string | null {
  const said = (line: Line) => markdownRuns(line as never);
  const parts: string[] = [];
  for (const one of blocks) {
    const all: (string | null)[] =
      one.type === 'paragraph'
        ? one.lines.map(said)
        : one.type === 'heading'
          ? [said(one.line)].map((line) =>
              line === null ? null : `${'#'.repeat(one.level)} ${line}`
            )
          : one.type === 'list'
            ? one.items.map((item, i) => {
                const line = said(item);
                return line === null
                  ? null
                  : `${one.ordered ? `${one.start + i}.` : '-'} ${line}`;
              })
            : [null];
    if (all.includes(null)) return null;
    parts.push(all.join('\n'));
  }
  const text = parts.join('\n\n');
  return LESSON_MARKS.test(text) ? null : text;
}

/** What to keep of the editor's document; empty for an empty one. */
export function lessonDocText(doc: EditorNode): string {
  const blocks = fromLessonDoc(doc);
  if (!blocks.length) return '';
  const markdown = markdownOf(blocks);
  return markdown !== null &&
    JSON.stringify(lessonBlocks(markdown)) === JSON.stringify(blocks)
    ? markdown
    : JSON.stringify({ v: 1, blocks });
}

/** Its plain words, for a list or a look at an older version. */
export function lessonWords(text: string): string {
  const plain = (line: Line): string =>
    line
      .map((one) => (one.type === 'text' ? one.text : plain(one.children)))
      .join('');
  return lessonBlocks(text)
    .map((one) => {
      switch (one.type) {
        case 'heading':
          return plain(one.line);
        case 'code':
          return one.code;
        case 'table':
          return [one.head, ...one.rows]
            .map((row) => row.map(plain).filter(Boolean).join(', '))
            .join('\n');
        case 'list':
          return one.items.map(plain).join('\n');
        default:
          return one.lines.map(plain).join('\n');
      }
    })
    .join('\n\n');
}
