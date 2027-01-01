/*
 * The rich text editor's document (app#1151, Levuche/ui#469) and the text
 * a field saves. The editor (Tiptap, src/components/settings/rich-text.tsx)
 * works on ProseMirror JSON; a field keeps @levuche/ui's rich text: markdown
 * when what's written can be said in markdown, as every field held before,
 * and a rich document (`{"v":1,...}`) when it uses underline, a highlighter,
 * a colour, a font, a size or a line style. Plain functions, so they run in
 * tests with no browser.
 */
import {
  parseRichText,
  richDocText,
  RICH_LINE_STYLES,
  RICH_SIZES,
  type RichBlock,
  type RichInline,
  type RichLine,
  type RichLineStyle,
  type RichSize,
} from '@levuche/ui';

/** A mark on a run of the editor's text. */
export type EditorMark =
  | { type: 'bold' | 'italic' | 'strike' | 'underline' | 'highlight' }
  | { type: 'link'; attrs: { href: string } }
  | {
      type: 'textStyle';
      attrs: {
        color?: string | null;
        font?: string | null;
        size?: string | null;
      };
    };

/** A node of the editor's document. */
export type EditorNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: EditorNode[];
  text?: string;
  marks?: EditorMark[];
};

type Marks = {
  bold?: true;
  italic?: true;
  strike?: true;
  underline?: true;
  highlight?: true;
  link?: string;
  color?: string;
  font?: string;
  size?: RichSize;
};

/** A run's marks as the editor keeps them. */
function editorMarks(marks: Marks): EditorMark[] {
  const out: EditorMark[] = [];
  for (const type of [
    'bold',
    'italic',
    'strike',
    'underline',
    'highlight',
  ] as const)
    if (marks[type]) out.push({ type });
  if (marks.link) out.push({ type: 'link', attrs: { href: marks.link } });
  if (marks.color || marks.font || marks.size)
    out.push({
      type: 'textStyle',
      attrs: {
        color: marks.color ?? null,
        font: marks.font ?? null,
        size: marks.size ?? null,
      },
    });
  return out;
}

/** A line of rich text as the editor's text nodes. */
function lineNodes(line: RichLine, marks: Marks = {}): EditorNode[] {
  return line.flatMap((node): EditorNode[] => {
    switch (node.type) {
      case 'text': {
        const on = editorMarks(marks);
        return [
          {
            type: 'text',
            text: node.text,
            ...(on.length ? { marks: on } : {}),
          },
        ];
      }
      case 'strong':
        return lineNodes(node.children, { ...marks, bold: true });
      case 'em':
        return lineNodes(node.children, { ...marks, italic: true });
      case 'del':
        return lineNodes(node.children, { ...marks, strike: true });
      case 'u':
        return lineNodes(node.children, { ...marks, underline: true });
      case 'hl':
        return lineNodes(node.children, { ...marks, highlight: true });
      case 'link':
        return lineNodes(node.children, { ...marks, link: node.href });
      case 'color':
        return lineNodes(node.children, { ...marks, color: node.color });
      case 'font':
        return lineNodes(node.children, { ...marks, font: node.font });
      case 'size':
        return lineNodes(node.children, { ...marks, size: node.size });
    }
  });
}

/** A paragraph's lines, with a hard break between each. */
function paragraph(lines: RichLine[], style?: RichLineStyle): EditorNode {
  const content = lines.flatMap((line, i) => [
    ...(i > 0 ? [{ type: 'hardBreak' }] : []),
    ...lineNodes(line),
  ]);
  return {
    type: 'paragraph',
    attrs: { lineStyle: style ?? null },
    ...(content.length ? { content } : {}),
  };
}

/** What a field holds, as the editor's document. */
export function toEditorDoc(text: string | null | undefined): EditorNode {
  const content = parseRichText(text).map((block): EditorNode => {
    if (block.type === 'list')
      return {
        type: block.ordered ? 'orderedList' : 'bulletList',
        ...(block.ordered ? { attrs: { start: block.start } } : {}),
        content: block.items.map((item) => ({
          type: 'listItem',
          content: [paragraph([item])],
        })),
      };
    if (block.type === 'heading') return paragraph([block.line], 'subtitle');
    return paragraph(block.lines, block.style);
  });
  return {
    type: 'doc',
    content: content.length ? content : [paragraph([])],
  };
}

/** A colour the editor holds as #rrggbb, from #rgb, #rrggbb or rgb(). */
export function editorColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const color = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(color)) return color;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(color);
  if (short)
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const rgb =
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*1(?:\.0*)?\s*)?\)$/.exec(
      color
    );
  if (!rgb) return null;
  const parts = rgb.slice(1, 4).map(Number);
  if (parts.some((part) => part > 255)) return null;
  return `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

/** A text node as rich runs: its marks wrapped around its words. */
function runOf(node: EditorNode): RichInline | null {
  if (!node.text) return null;
  let run: RichInline = { type: 'text', text: node.text };
  const marks = node.marks ?? [];
  const has = (type: string) => marks.some((mark) => mark.type === type);
  // Innermost first, so the order is always the same.
  if (has('bold')) run = { type: 'strong', children: [run] };
  if (has('italic')) run = { type: 'em', children: [run] };
  if (has('strike')) run = { type: 'del', children: [run] };
  if (has('underline')) run = { type: 'u', children: [run] };
  if (has('highlight')) run = { type: 'hl', children: [run] };
  const style = marks.find((mark) => mark.type === 'textStyle') as
    Extract<EditorMark, { type: 'textStyle' }> | undefined;
  const color = editorColor(style?.attrs?.color);
  if (color) run = { type: 'color', color, children: [run] };
  const size = style?.attrs?.size;
  if ((RICH_SIZES as readonly unknown[]).includes(size))
    run = { type: 'size', size: size as RichSize, children: [run] };
  const font = style?.attrs?.font;
  if (typeof font === 'string' && font)
    run = { type: 'font', font, children: [run] };
  const link = marks.find((mark) => mark.type === 'link') as
    Extract<EditorMark, { type: 'link' }> | undefined;
  if (link?.attrs?.href)
    run = { type: 'link', href: String(link.attrs.href), children: [run] };
  return run;
}

/** A paragraph's lines, split at its hard breaks. */
function linesOf(node: EditorNode | undefined): RichLine[] {
  const lines: RichLine[] = [[]];
  for (const child of node?.content ?? []) {
    if (child.type === 'hardBreak') lines.push([]);
    else {
      const run = runOf(child);
      if (run) lines.at(-1)!.push(run);
    }
  }
  return lines.filter((line) => line.length > 0);
}

/** The editor's document as rich text blocks. */
export function fromEditorDoc(doc: EditorNode): RichBlock[] {
  const blocks: RichBlock[] = [];
  for (const node of doc.content ?? []) {
    if (node.type === 'paragraph') {
      const lines = linesOf(node);
      if (!lines.length) continue;
      const style = node.attrs?.lineStyle;
      blocks.push({
        type: 'paragraph',
        lines,
        ...((RICH_LINE_STYLES as readonly unknown[]).includes(style)
          ? { style: style as RichLineStyle }
          : {}),
      });
    } else if (node.type === 'bulletList' || node.type === 'orderedList') {
      const items = (node.content ?? [])
        .map((item) =>
          (item.content ?? [])
            .filter((part) => part.type === 'paragraph')
            .flatMap((part) => linesOf(part))
            .reduce<RichLine>(
              (all, line, i) =>
                i === 0 ? line : [...all, { type: 'text', text: ' ' }, ...line],
              []
            )
        )
        .filter((item) => item.length > 0);
      if (!items.length) continue;
      const start = Number(node.attrs?.start ?? 1);
      blocks.push({
        type: 'list',
        ordered: node.type === 'orderedList',
        start: Number.isInteger(start) && start >= 0 ? start : 1,
        items,
      });
    }
  }
  return blocks;
}

const escape = (text: string) => text.replace(/([*_~[\]()\\])/g, '\\$1');

/** Runs as markdown, or null when one has a mark markdown can't say. */
export function markdownRuns(nodes: RichLine): string | null {
  let out = '';
  for (const node of nodes) {
    if (node.type === 'text') {
      out += escape(node.text);
      continue;
    }
    const inner = markdownRuns(node.children);
    if (inner === null) return null;
    if (node.type === 'strong') out += `**${inner}**`;
    else if (node.type === 'em') out += `*${inner}*`;
    else if (node.type === 'del') out += `~~${inner}~~`;
    else if (node.type === 'link') out += `[${inner}](${escape(node.href)})`;
    else return null;
  }
  return out;
}

/** Blocks as markdown, or null when markdown can't say them. */
function markdownOf(blocks: readonly RichBlock[]): string | null {
  const parts: string[] = [];
  for (const block of blocks) {
    if (block.type === 'heading') return null;
    if (block.type === 'paragraph') {
      if (block.style) return null;
      const lines = block.lines.map(markdownRuns);
      if (lines.some((line) => line === null)) return null;
      parts.push(lines.join('\n'));
    } else {
      const items = block.items.map(markdownRuns);
      if (items.some((item) => item === null)) return null;
      parts.push(
        items
          .map((item, i) =>
            block.ordered ? `${block.start + i}. ${item}` : `- ${item}`
          )
          .join('\n')
      );
    }
  }
  return parts.join('\n\n');
}

/**
 * The text a field saves for the editor's document: markdown when markdown
 * says exactly the same (read back, it's the same blocks), so a field keeps
 * the plain text it always had; otherwise a rich document. Empty for an
 * empty editor.
 */
export function editorDocText(doc: EditorNode): string {
  const blocks = fromEditorDoc(doc);
  if (!blocks.length) return '';
  const markdown = markdownOf(blocks);
  if (
    markdown !== null &&
    JSON.stringify(parseRichText(markdown)) === JSON.stringify(blocks)
  )
    return markdown;
  return richDocText(blocks);
}
