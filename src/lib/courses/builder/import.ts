/*
 * Lessons out of a folder of files or a list of titles (docs/COURSES.md,
 * "The builder"). Pure: the screen shows what this answers before anything
 * is added, and the creator may change it there.
 */
import type { MediaKind } from '../words.ts';

export const TITLE_MAX = 150;
/** One folder or list at once. */
export const IMPORT_MAX = 1000;

/** One line of what will be added. `level` is 1 for the top. */
export interface Line<File = never> {
  level: number;
  section: boolean;
  title: string;
  /** What goes into the lesson, in order. */
  files: { file: File; kind: MediaKind }[];
  /** Captions found beside a video of the same name. */
  captions: { file: File; language: string | null }[];
}

/* ------------------------------------------------------------- names */

const cut = (title: string) => title.slice(0, TITLE_MAX).trim();

/**
 * A file's or folder's name as a title: no ending, no number in front, no
 * low lines. A name that is only a number stays.
 */
export function cleanName(name: string, folder = false): string {
  const bare = folder ? name : name.replace(/\.[A-Za-z0-9]{1,5}$/, '');
  const words = bare
    .replace(/[_\u00a0]+/g, ' ')
    // "intro-to-colour", but not "Part 1 - Colour" or "e-mail list".
    .replace(/^\S+$/, (one) =>
      (one.match(/-/g)?.length ?? 0) > 1 ? one.replaceAll('-', ' ') : one
    )
    .replace(/\s+/g, ' ')
    .trim();
  const title = words.replace(
    /^(?:(?:\d{1,3}(?:\.\d{1,3})*)\s*[-–.):]+(?!\d)\s*|(?:0\d{1,2}|\d{1,2}(?:\.\d{1,3})*)\s+(?=\D))(?=\S)/,
    ''
  );
  const chosen = title || words;
  // Capital first, unless the name has capitals of its own, as "iPhone".
  return cut(
    /[A-Z]/.test(chosen)
      ? chosen
      : chosen.charAt(0).toUpperCase() + chosen.slice(1)
  );
}

const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/* ------------------------------------------------------------- files */

const KINDS: Record<Exclude<MediaKind, 'file'>, RegExp> = {
  video: /\.(mp4|mov|m4v|webm|mkv|avi|mpe?g|3gp|wmv)$/i,
  audio: /\.(mp3|m4a|wav|aac|ogg|flac|opus)$/i,
  pdf: /\.pdf$/i,
  picture: /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i,
};
const CAPTIONS = /(?:[._-]([a-z]{2}(?:-[a-z0-9]{2,4})?))?\.(?:vtt|srt)$/i;
/** What computers leave in folders by themselves. */
const LEFT_OVER = /^(\.|~\$|thumbs\.db$|desktop\.ini$|__macosx$|icon\r?$)/i;

export function kindOfFile(name: string, type = ''): MediaKind {
  for (const [kind, ending] of Object.entries(KINDS))
    if (ending.test(name)) return kind as MediaKind;
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type.startsWith('image/')) return 'picture';
  return type === 'application/pdf' ? 'pdf' : 'file';
}

/** Inside one lesson: what is watched first, then what is read. */
const FIRST: readonly MediaKind[] = [
  'video',
  'audio',
  'picture',
  'pdf',
  'file',
];

interface Folder<File> {
  folders: Map<string, Folder<File>>;
  files: { name: string; file: File; type: string }[];
}

/**
 * Files, each with its path in the folder that was dropped, as sections and
 * lessons in the order of their names. Files of one name make one lesson.
 * A folder that is the only thing dropped isn't a section: it's the course.
 * Folders too deep for the outline go flat into the last level there is.
 */
export function linesOfFiles<File>(
  dropped: readonly { path: string; type?: string; file: File }[],
  levels = 3
): { lines: Line<File>[]; left: string[] } {
  const root: Folder<File> = { folders: new Map(), files: [] };
  const left: string[] = [];
  for (const { path, type = '', file } of dropped) {
    const parts = path.split('/').filter(Boolean);
    const name = parts.pop();
    if (!name) continue;
    if (parts.some((one) => LEFT_OVER.test(one)) || LEFT_OVER.test(name))
      continue;
    let at = root;
    for (const part of parts.slice(0, 20)) {
      const next = at.folders.get(part) ?? { folders: new Map(), files: [] };
      at.folders.set(part, next);
      at = next;
    }
    at.files.push({ name, file, type });
  }
  let top = root;
  while (!top.files.length && top.folders.size === 1)
    top = [...top.folders.values()][0];

  const lines: Line<File>[] = [];
  const walk = (folder: Folder<File>, level: number) => {
    const lessons = new Map<string, Line<File>>();
    const captions: {
      base: string;
      name: string;
      found: Line<File>['captions'][0];
    }[] = [];
    for (const { name, file, type } of folder.files) {
      const words = CAPTIONS.exec(name);
      if (words) {
        captions.push({
          base: name.slice(0, words.index).toLowerCase(),
          name,
          found: { file, language: words[1]?.toLowerCase() ?? null },
        });
        continue;
      }
      const base = name.replace(/\.[^.]*$/, '').toLowerCase();
      const line = lessons.get(base) ?? {
        level,
        section: false,
        title: cleanName(name),
        files: [],
        captions: [],
      };
      line.files.push({ file, kind: kindOfFile(name, type) });
      lessons.set(base, line);
    }
    for (const { base, name, found } of captions) {
      const line = lessons.get(base);
      if (
        line?.files.some((one) => one.kind === 'video' || one.kind === 'audio')
      )
        line.captions.push(found);
      else left.push(name);
    }
    for (const line of lessons.values())
      line.files.sort((a, b) => FIRST.indexOf(a.kind) - FIRST.indexOf(b.kind));
    const here = [
      ...[...lessons].map(([name, line]) => ({ name, line, folder: null })),
      ...[...folder.folders].map(([name, one]) => ({
        name,
        line: null,
        folder: one,
      })),
    ].sort((a, b) => order.compare(a.name, b.name));
    for (const one of here) {
      if (one.line) lines.push(one.line);
      else if (level < levels) {
        lines.push({
          level,
          section: true,
          title: cleanName(one.name, true) || one.name,
          files: [],
          captions: [],
        });
        walk(one.folder!, level + 1);
      } else walk(one.folder!, level);
    }
  };
  walk(top, 1);
  return { lines: withoutEmpty(lines), left };
}

/** Sections with nothing in them say nothing: a folder of leftovers. */
function withoutEmpty<File>(lines: Line<File>[]): Line<File>[] {
  return lines.filter((line, i) => {
    if (!line.section) return true;
    for (const next of lines.slice(i + 1)) {
      if (next.level <= line.level) return false;
      if (!next.section) return true;
    }
    return false;
  });
}

/* ------------------------------------------------------------ titles */

const SECTION_WORD =
  /^(module|section|week|chapter|part|unit|day|stage|phase|topic)\s+(\d+|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i;
/** How long a lesson is, at the end of its line. */
const LENGTH =
  /\s*[-–(\[]*\s*\b\d{1,2}(?::\d{2}){1,2}\b\s*(?:min(?:utes)?)?[)\]]*\s*$/i;

/**
 * A pasted list as sections and lessons. A line is a section when more
 * lines stand further in below it, when it starts with # or ends with a
 * colon, or when it reads "Week 2". Two columns, as copied out of a
 * spreadsheet, are section and lesson.
 */
export function linesOfText(text: string, levels = 3): Line[] {
  const raw = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => line.trim())
    .slice(0, IMPORT_MAX * 2);
  const columns = raw.map((line) => line.trimEnd().split('\t'));
  if (
    raw.length > 1 &&
    columns.every((one) => one.length === 2 && one[1].trim())
  )
    return ofColumns(columns.map((one) => [one[0].trim(), one[1].trim()]));

  const read = raw.flatMap((line) => {
    const heading = /^\s*(#{1,6})\s+(.*)$/.exec(line);
    const space = /^[\s\u00a0]*/.exec(line)![0].replaceAll('\t', '    ').length;
    const words = (heading ? heading[2] : line)
      .trim()
      .replace(/^(?:[-*•◦▪–]|\[[ xX]?\])\s+/, '')
      .replace(/^\*\*(.+)\*\*:?$/, '$1')
      .replace(LENGTH, '');
    const bare = words.replace(/:$/, '').trim();
    if (!bare) return [];
    return {
      space,
      heading: heading ? heading[1].length : 0,
      said: words.endsWith(':') || SECTION_WORD.test(bare),
      title: SECTION_WORD.test(bare) ? cut(bare) : cleanTitle(bare),
    };
  });
  const headed = read.some((one) => one.heading);
  const smallest = Math.min(
    ...read.flatMap((one) => (one.heading ? one.heading : []))
  );
  const lines: Line[] = [];
  /** The sections the next line may stand in, with how far in each was. */
  let open: { space: number; level: number; heading: number }[] = [];
  read.forEach((one, i) => {
    const next = read[i + 1];
    const deeper = Boolean(next && !next.heading && next.space > one.space);
    const section = headed
      ? one.heading > 0 || deeper
      : deeper || (one.said && Boolean(next));
    if (one.heading)
      open = open.filter((up) => up.heading && up.heading < one.heading);
    else
      open = open.filter(
        (up) =>
          up.heading ||
          up.space < one.space ||
          // "Week 1", then its lessons no further in.
          (up.space === one.space && !section)
      );
    const level = Math.min(
      one.heading ? one.heading - smallest + 1 : (open.at(-1)?.level ?? 0) + 1,
      levels
    );
    // No room for a section on the last level: it's a lesson there.
    const fits = section && level < levels;
    lines.push(plain(fits, level, one.title));
    if (fits) open.push({ space: one.space, level, heading: one.heading });
  });
  return lines.slice(0, IMPORT_MAX);
}

const plain = (section: boolean, level: number, title: string): Line => ({
  level,
  section,
  title,
  files: [],
  captions: [],
});

/** "1.2 Colour" and "Lesson 4: Colour" are "Colour". */
const cleanTitle = (words: string) =>
  cut(
    words
      .replace(/^(?:\d{1,3}(?:\.\d{1,3})*)[.):]?\s+(?=\S)/, '')
      .replace(/^(?:lesson|lecture|video|class)\s+\d{1,3}\s*[-–.:)]\s*/i, '')
      .trim() || words
  );

function ofColumns(rows: string[][]): Line[] {
  const lines: Line[] = [];
  let section: string | null = null;
  // Its own headings: "Section", "Lesson".
  const start = /^(section|module|chapter|week|unit)$/i.test(rows[0][0])
    ? 1
    : 0;
  for (const [name, title] of rows.slice(start)) {
    // A cell left empty is the one above it.
    if (name && name !== section) {
      section = name;
      lines.push(plain(true, 1, cut(name)));
    }
    lines.push(plain(false, section ? 2 : 1, cleanTitle(title)));
  }
  return lines.slice(0, IMPORT_MAX);
}

/**
 * The text of a file somebody chose: a spreadsheet saved as text has commas
 * between its columns, and maybe marks round a cell.
 */
export function textOfFile(name: string, text: string): string {
  const clean = text.replace(/^\ufeff/, '');
  if (!/\.csv$/i.test(name)) return clean;
  return cellsOf(clean)
    .map((row) => row.filter((_, i) => i < 2).join('\t'))
    .join('\n');
}

function cellsOf(text: string): string[][] {
  const mark = /^[^\n",]*;/.test(text) ? ';' : ',';
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char === '\n' || char === '\t' ? ' ' : char;
    } else if (char === '"' && !cell) quoted = true;
    else if (char === mark || char === '\n') {
      rows.at(-1)!.push(cell.replace(/\r$/, '').trim());
      cell = '';
      if (char === '\n') rows.push([]);
    } else cell += char;
  }
  rows.at(-1)!.push(cell.trim());
  return rows.filter((row) => row.some(Boolean));
}

/* -------------------------------------------------- lines into a tree */

export interface TreeOf<File = never> {
  kind: 'section' | 'lesson';
  title: string;
  line: Line<File>;
  inside: TreeOf<File>[];
}

/** Whatever the creator made of the lines: a lesson never holds another. */
export function treeOf<File>(lines: readonly Line<File>[]): TreeOf<File>[] {
  const top: TreeOf<File>[] = [];
  const open: { level: number; inside: TreeOf<File>[] }[] = [
    { level: 0, inside: top },
  ];
  for (const line of lines) {
    if (!line.title.trim()) continue;
    while (open.at(-1)!.level >= line.level) open.pop();
    const one: TreeOf<File> = {
      kind: line.section ? 'section' : 'lesson',
      title: cut(line.title),
      line,
      inside: [],
    };
    open.at(-1)!.inside.push(one);
    if (line.section) open.push({ level: line.level, inside: one.inside });
  }
  return top;
}
