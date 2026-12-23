/*
 * The help guides (#37): short Markdown files in docs/help/, kept with the
 * code so a guide changes in the same pull request as its screen. This file
 * reads them into a small tree the Help screen draws, and searches them.
 *
 * Only a small part of Markdown is read: headings, paragraphs, lists,
 * **strong**, *emphasis*, `code`, code blocks, links and pictures. Nothing in a file is
 * ever drawn as HTML: a tag is kept as plain text, and React escapes it like
 * any other words. A link opens only when it is https, another guide
 * (`sites.md`), a place on the page (`#heading`) or a path in the app
 * (`/new`); any other link keeps its words and loses the link.
 *
 * A picture is a line of its own, `![What it shows](pictures/<name>.png)`,
 * naming a file in public/guide-pictures/ (taken by
 * e2e/help-pictures.spec.ts, all PICTURE_SIZE). Its words are its alt text
 * and can't be empty; any other picture line stays as plain words.
 *
 * Plain data and functions with no Next.js in them, so they run on the
 * server, in the browser and in tests (src/lib/help.test.ts).
 */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] };

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; id: string; children: Inline[] }
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; items: Inline[][] }
  | { type: 'code'; text: string }
  | { type: 'picture'; src: string; alt: string };

/**
 * Every guide picture's size, in pixels: a desktop screen at 1280 × 800,
 * which the Help screen draws scaled down to fit.
 */
export const PICTURE_SIZE = { width: 1280, height: 800 } as const;

/** Where guide pictures are served from: public/guide-pictures/. */
export const PICTURE_PATH = '/guide-pictures/';

/** `![alt](pictures/name.png)` on a line of its own. */
const PICTURE =
  /^!\[([^\]]*\S[^\]]*)\]\((?:\.\/)?pictures\/([a-z0-9]+(?:-[a-z0-9]+)*\.png)\)$/;

/** What the search looks through, and what the list of guides shows. */
export interface GuideEntry {
  /** The guide's file name without `.md`: its address is /help/<slug>. */
  slug: string;
  /** From the guide's `# ` heading. */
  title: string;
  /** The guide's first paragraph, as plain text. */
  summary: string;
  /** Its `##` and `###` headings, as plain text. */
  headings: string[];
  /** All its words, as plain text. */
  body: string;
}

/** A guide's address and name, all a link to it needs. */
export type GuideTitle = Pick<GuideEntry, 'slug' | 'title'>;

export interface Guide extends GuideEntry {
  /** The guide below its title. */
  blocks: Block[];
}

/** A guide's file name: lowercase letters and numbers with hyphens. */
export const GUIDE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const FRAGMENT = /^#[A-Za-z0-9_-]+$/;
const GUIDE_LINK =
  /^(?:\.\/)?([a-z0-9]+(?:-[a-z0-9]+)*)\.md(#[A-Za-z0-9_-]+)?$/;
const APP_PATH = /^\/(?![/\\])[A-Za-z0-9._~/-]*(?:#[A-Za-z0-9_-]+)?$/;

/**
 * Where a link in a guide may go, or null when it may not: https addresses
 * (with no name or password in them), other guides, places on the page and
 * paths in the app. Everything else, such as `javascript:`, `data:`,
 * `http:` or `//host`, is refused.
 */
export function safeHref(raw: string): string | null {
  const href = raw.trim();
  // No spaces, control characters or backslashes anywhere: browsers read
  // some of them in ways that change where a link goes.
  if (!href || /[\s\\\u0000-\u001f\u007f]/.test(href)) return null;
  if (FRAGMENT.test(href)) return href;
  const guide = GUIDE_LINK.exec(href);
  if (guide) return `/help/${guide[1]}${guide[2] ?? ''}`;
  if (APP_PATH.test(href)) return href;
  if (!/^https:\/\//i.test(href)) return null;
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Straight quotes to curly ones in the guide's words (Levuche's copy uses
 * ’ “ ”), leaving code alone: an apostrophe inside a word, and double quotes
 * that open after a space or at the start.
 */
function curly(text: string): string {
  return text
    .replace(/(\w)'(\w)/g, '$1’$2')
    .replace(/(^|[\s([{])"/g, '$1“')
    .replace(/"/g, '”');
}

/** Adds text to a list of inlines, joined to the text before it. */
function pushText(out: Inline[], text: string) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last?.type === 'text') last.text += text;
  else out.push({ type: 'text', text });
}

/** The closing `]` of a link's words, allowing balanced brackets inside. */
function closingBracket(source: string, from: number): number {
  let depth = 0;
  for (let i = from; i < source.length; i++) {
    const c = source[i];
    if (c === '\\') i++;
    else if (c === '[') depth++;
    else if (c === ']') {
      if (depth === 0) return i;
      depth--;
    }
  }
  return -1;
}

/**
 * The end of an emphasis run that opened at `from` with `marker` (`*`, `**`,
 * `_` or `__`), or -1. The words inside can't start or end with a space,
 * and `_` only counts at the edges of words, so snake_case stays as it is.
 */
function closingMarker(source: string, from: number, marker: string): number {
  const start = from + marker.length;
  if (start >= source.length || /\s/.test(source[start])) return -1;
  for (let i = start + 1; i <= source.length - marker.length; i++) {
    if (source[i] === '\\') {
      i++;
      continue;
    }
    if (source[i] === '`') {
      const end = source.indexOf('`', i + 1);
      if (end === -1) break;
      i = end;
      continue;
    }
    if (!source.startsWith(marker, i)) continue;
    // Looking for `*`, a `**` belongs to something inside: skip both.
    const char = marker[0];
    if (marker.length === 1 && source[i + 1] === char) {
      i++;
      continue;
    }
    if (/\s/.test(source[i - 1])) continue;
    if (char === '_' && /\w/.test(source[i + marker.length] ?? '')) continue;
    return i;
  }
  return -1;
}

/** One line (or a few joined lines) of a guide's words, as inlines. */
export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  let text = '';
  const flush = () => {
    pushText(out, curly(text));
    text = '';
  };

  for (let i = 0; i < source.length; i++) {
    const c = source[i];

    // A backslash keeps the next mark as it is: \* is a star.
    if (c === '\\' && /[\\`*_[\]()#+\-.!<>"']/.test(source[i + 1] ?? '')) {
      text += source[++i];
      continue;
    }

    if (c === '`') {
      let ticks = 1;
      while (source[i + ticks] === '`') ticks++;
      const fence = '`'.repeat(ticks);
      const end = source.indexOf(fence, i + ticks);
      if (end !== -1) {
        flush();
        out.push({ type: 'code', text: source.slice(i + ticks, end).trim() });
        i = end + ticks - 1;
        continue;
      }
      text += fence;
      i += ticks - 1;
      continue;
    }

    if (c === '[') {
      const close = closingBracket(source, i + 1);
      const target =
        close !== -1 && source[close + 1] === '('
          ? /^\(\s*([^\s()]*)\s*\)/.exec(source.slice(close + 1))
          : null;
      if (target) {
        flush();
        const children = parseInline(source.slice(i + 1, close));
        const href = safeHref(target[1]);
        if (href) out.push({ type: 'link', href, children });
        else for (const child of children) mergeInline(out, child);
        i = close + target[0].length;
        continue;
      }
    }

    // <https://…>: a bare address the writer meant as a link.
    if (c === '<') {
      const auto = /^<(https:\/\/[^\s<>]+)>/.exec(source.slice(i));
      if (auto) {
        flush();
        const href = safeHref(auto[1]);
        if (href)
          out.push({
            type: 'link',
            href,
            children: [{ type: 'text', text: auto[1] }],
          });
        else pushText(out, auto[1]);
        i += auto[0].length - 1;
        continue;
      }
    }

    if (c === '*' || c === '_') {
      // `_` opens only at the start of a word.
      const canOpen = c === '*' || !/\w/.test(source[i - 1] ?? '');
      const markers = source[i + 1] === c ? [c + c, c] : [c];
      let matched = false;
      for (const marker of canOpen ? markers : []) {
        const end = closingMarker(source, i, marker);
        if (end === -1) continue;
        flush();
        out.push({
          type: marker.length === 2 ? 'strong' : 'em',
          children: parseInline(source.slice(i + marker.length, end)),
        });
        i = end + marker.length - 1;
        matched = true;
        break;
      }
      if (matched) continue;
      // A mark that closes nothing stays as it is.
    }

    text += c;
  }
  flush();
  return out;
}

/** Adds an inline to a list, joining text to the text before it. */
function mergeInline(out: Inline[], inline: Inline) {
  if (inline.type === 'text') pushText(out, inline.text);
  else out.push(inline);
}

/** The words of some inlines, with no marks. */
export function plainText(inlines: Inline[]): string {
  return inlines
    .map((inline) =>
      inline.type === 'text' || inline.type === 'code'
        ? inline.text
        : plainText(inline.children)
    )
    .join('');
}

/** An id for a heading, from its words: "If something goes wrong" → if-something-goes-wrong. */
export function headingId(text: string): string {
  return (
    text
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[’']/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'section'
  );
}

const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const LIST_ITEM = /^ {0,3}([-*+]|\d{1,9}[.)])\s+(.*)$/;
const FENCE = /^ {0,3}(```+|~~~+)/;

/** Whether a list marker starts a numbered list. */
const isOrdered = (marker: string) => /\d/.test(marker);

/** A whole guide's Markdown, as blocks. */
export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  const ids = new Map<string, number>();
  let paragraph: string[] = [];

  const endParagraph = () => {
    if (paragraph.length)
      blocks.push({
        type: 'paragraph',
        children: parseInline(paragraph.join(' ')),
      });
    paragraph = [];
  };
  const uniqueId = (text: string) => {
    const id = headingId(text);
    const seen = ids.get(id) ?? 0;
    ids.set(id, seen + 1);
    return seen ? `${id}-${seen + 1}` : id;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      endParagraph();
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      endParagraph();
      const code: string[] = [];
      for (i++; i < lines.length; i++) {
        if (lines[i].trim().startsWith(fence[1])) break;
        code.push(lines[i]);
      }
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }

    const picture = PICTURE.exec(line.trim());
    if (picture) {
      endParagraph();
      blocks.push({
        type: 'picture',
        src: `${PICTURE_PATH}${picture[2]}`,
        alt: picture[1].trim(),
      });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      endParagraph();
      const children = parseInline(heading[2] ?? '');
      blocks.push({
        type: 'heading',
        level: Math.min(heading[1].length, 4) as 1 | 2 | 3 | 4,
        id: uniqueId(plainText(children)),
        children,
      });
      continue;
    }

    const first = LIST_ITEM.exec(line);
    if (first) {
      endParagraph();
      const ordered = isOrdered(first[1]);
      const items: string[][] = [[first[2]]];
      let next = i + 1;
      while (next < lines.length) {
        const line = lines[next];
        const item = LIST_ITEM.exec(line);
        if (item && isOrdered(item[1]) === ordered) {
          items.push([item[2]]);
          next++;
          continue;
        }
        if (item || HEADING.test(line) || FENCE.test(line)) break;
        if (line.trim()) {
          // A line under an item carries on its words.
          items[items.length - 1].push(line.trim());
          next++;
          continue;
        }
        // A blank line ends the list, unless another item, or a paragraph
        // indented under the last one, follows it.
        let after = next + 1;
        while (after < lines.length && !lines[after].trim()) after++;
        const following = LIST_ITEM.exec(lines[after] ?? '');
        if (
          (following && isOrdered(following[1]) === ordered) ||
          /^\s{2,}\S/.test(lines[after] ?? '')
        ) {
          next = after;
          continue;
        }
        break;
      }
      i = next - 1;
      blocks.push({
        type: 'list',
        ordered,
        start: ordered ? Number.parseInt(first[1], 10) : 1,
        items: items.map((words) => parseInline(words.join(' '))),
      });
      continue;
    }

    paragraph.push(line.trim());
  }
  endParagraph();
  return blocks;
}

/** The words in some blocks, as one plain string. */
function blocksText(blocks: Block[]): string {
  return blocks
    .filter(
      (block): block is Exclude<Block, { type: 'picture' }> =>
        block.type !== 'picture'
    )
    .map((block) =>
      block.type === 'code'
        ? block.text
        : block.type === 'list'
          ? block.items.map(plainText).join(' ')
          : plainText(block.children)
    )
    .join(' ');
}

/**
 * A guide from its file: the `# ` heading is its title (the slug if it has
 * none) and the first paragraph its summary.
 */
export function readGuide(slug: string, source: string): Guide {
  const all = parseMarkdown(source);
  const titleAt = all.findIndex(
    (block) => block.type === 'heading' && block.level === 1
  );
  const titleBlock = titleAt === -1 ? null : all[titleAt];
  const blocks = all.filter((_, i) => i !== titleAt);
  const firstParagraph = blocks.find((block) => block.type === 'paragraph');
  return {
    slug,
    title:
      titleBlock?.type === 'heading' ? plainText(titleBlock.children) : slug,
    summary:
      firstParagraph?.type === 'paragraph'
        ? plainText(firstParagraph.children)
        : '',
    headings: blocks.flatMap((block) =>
      block.type === 'heading' ? [plainText(block.children)] : []
    ),
    body: blocksText(blocks),
    blocks,
  };
}

/**
 * Words for matching: lowercase, without accents, with curly apostrophes
 * made straight, and every other mark a space.
 */
export function searchWords(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’‘']/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * The guides that hold every word of the query, best first: a word in a
 * guide's title counts most, then its summary and headings, then the rest.
 * Guides that match as well keep their order. An empty query answers every
 * guide.
 */
export function searchGuides<T extends GuideEntry>(
  guides: readonly T[],
  query: string
): T[] {
  const words = searchWords(query);
  if (!words.length) return [...guides];
  const join = (parts: string[]) =>
    ` ${searchWords(parts.join(' ')).join(' ')} `;
  return guides
    .map((guide, order) => {
      const title = join([guide.title]);
      const close = join([guide.summary, ...guide.headings]);
      const all = join([guide.title, guide.summary, guide.body]);
      let score = 0;
      for (const word of words) {
        // A word matches the start of a word in the guide, so "pub" finds
        // "publish" but "lish" doesn't.
        const at = ` ${word}`;
        if (title.includes(at)) score += 3;
        else if (close.includes(at)) score += 2;
        else if (all.includes(at)) score += 1;
        else return null;
      }
      return { guide, order, score };
    })
    .filter((hit) => hit !== null)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((hit) => hit.guide);
}

/** The longest search kept, in characters. */
export const MAX_QUERY = 100;

/** "1 guide", "3 guides". */
export const guideCount = (count: number) =>
  `${count} ${count === 1 ? 'guide' : 'guides'}`;
