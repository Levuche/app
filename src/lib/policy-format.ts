/*
 * The policy editor's formatting buttons (#10). A policy is written in
 * @levuche/ui's rich text format, so each button types that format's marks
 * around the selected words: ## for a heading, ** for bold, * for italic,
 * - or 1. for a list, [words](https://…) for a link. Plain functions, so
 * they're tested without a browser.
 */

export const FORMATS = [
  'heading',
  'bold',
  'italic',
  'bullets',
  'numbers',
  'link',
] as const;
export type Format = (typeof FORMATS)[number];

/** Each button's name, for its label. */
export const FORMAT_LABELS: Record<Format, string> = {
  heading: 'Heading',
  bold: 'Bold',
  italic: 'Italic',
  bullets: 'Bulleted list',
  numbers: 'Numbered list',
  link: 'Link',
};

/** Any list's mark at the start of a line. */
const LIST = /^([-*•]|\d+[.)]) /;

/** The text after a button: its value and what's selected in it. */
export interface Edited {
  value: string;
  start: number;
  end: number;
}

/** The start of the line `at` is on, and the end of the line `to` is on. */
function lines(value: string, at: number, to: number) {
  const start = value.lastIndexOf('\n', Math.max(at - 1, 0)) + 1;
  // A selection that ends with a line break ends on the line before it.
  const last = to > at && value[to - 1] === '\n' ? to - 1 : to;
  const found = value.indexOf('\n', Math.max(last, at));
  return {
    start: at === 0 ? 0 : start,
    end: found === -1 ? value.length : found,
  };
}

/** Puts `before` and `after` round the selection, or takes them off again. */
function wrap(
  value: string,
  start: number,
  end: number,
  before: string,
  after: string,
  placeholder: string
): Edited {
  // Markdown ignores ** with a space just inside it, and a double-click
  // often takes the space after a word, so spaces stay outside the marks.
  while (start < end && /\s/.test(value[start])) start++;
  while (end > start && /\s/.test(value[end - 1])) end--;
  const chosen = value.slice(start, end);
  if (
    value.slice(start - before.length, start) === before &&
    value.slice(end, end + after.length) === after &&
    chosen
  )
    return {
      value:
        value.slice(0, start - before.length) +
        chosen +
        value.slice(end + after.length),
      start: start - before.length,
      end: end - before.length,
    };
  const words = chosen || placeholder;
  return {
    value: value.slice(0, start) + before + words + after + value.slice(end),
    start: start + before.length,
    end: start + before.length + words.length,
  };
}

/** Starts each selected line with `mark`, or takes it off when all have it. */
function prefix(
  value: string,
  start: number,
  end: number,
  mark: (index: number) => string,
  has: RegExp,
  /** Marks of the same sort it replaces, such as a numbered list's. */
  strip: RegExp = has
): Edited {
  const range = lines(value, start, end);
  const chosen = value.slice(range.start, range.end).split('\n');
  const all = chosen.every((line) => has.test(line));
  const next = chosen
    .map((line, index) =>
      all ? line.replace(has, '') : mark(index) + line.replace(strip, '')
    )
    .join('\n');
  return {
    value: value.slice(0, range.start) + next + value.slice(range.end),
    start: range.start,
    end: range.start + next.length,
  };
}

/**
 * The text after pressing `format` with `start`…`end` selected. A second
 * press with the same words selected takes the format off again.
 */
export function applyFormat(
  format: Format,
  value: string,
  start: number,
  end: number
): Edited {
  const [from, to] = start <= end ? [start, end] : [end, start];
  switch (format) {
    case 'bold':
      return wrap(value, from, to, '**', '**', 'bold words');
    case 'italic':
      return wrap(value, from, to, '*', '*', 'words in italics');
    case 'heading':
      return prefix(value, from, to, () => '## ', /^#{2,3} /);
    case 'bullets':
      return prefix(value, from, to, () => '- ', /^[-*•] /, LIST);
    case 'numbers':
      return prefix(
        value,
        from,
        to,
        (index) => `${index + 1}. `,
        /^\d+[.)] /,
        LIST
      );
    case 'link': {
      const words = value.slice(from, to) || 'words to link';
      const href = 'https://';
      const added = `[${words}](${href})`;
      // The address is selected, ready to be typed over.
      const at = from + words.length + 3;
      return {
        value: value.slice(0, from) + added + value.slice(to),
        start: at,
        end: at + href.length,
      };
    }
  }
}
