import {
  customStyleIssues,
  type CustomStyleScope,
  type SettingField,
} from '@levuche/ui';

/*
 * Custom style (C19): CSS a creator writes for the whole site (the Design
 * tab, `customCss` on the theme) or for one section (`customCss` in its
 * look). @levuche/ui reads it with its own parser, keeps only what it
 * allows, scopes every rule to the site or the section, and refuses
 * anything that could load from another site, run a script or reach
 * outside (url(), @import, expression(), escapes, `</style>` and the like).
 * The page draws only a style with no problems; the editor, Publish and
 * AI agents' tools say what to change, line by line.
 */

/** Whether a setting holds custom style, and for what: ui's `kind`. */
export function cssScope(
  field: Pick<SettingField, 'type'> & { kind?: unknown }
): CustomStyleScope | undefined {
  if (field.type !== 'longText') return undefined;
  if (field.kind === 'sectionCss') return 'section';
  if (field.kind === 'siteCss') return 'site';
  return undefined;
}

/**
 * What to say when a custom style is longer than ui lets it be: ui's own
 * sentence (how many characters over, and for a section that shared rules
 * fit in the page's style), so the editor, the save action, Publish and AI
 * agents all say the same. Null when it fits.
 */
export function styleTooLong(
  css: string,
  scope: CustomStyleScope,
  limit: number
): string | null {
  if (css.length <= limit) return null;
  const [first] = customStyleIssues(css, scope);
  return (
    first?.message ??
    `This custom style has ${css.length.toLocaleString('en-US')} characters. Keep it to ${limit.toLocaleString('en-US')}.`
  );
}

/**
 * The box's words once `pasted` replaces what's selected, from `start` to
 * `end`, as the browser would put them in, so a paste can be checked
 * before it lands.
 */
export const pastedText = (
  value: string,
  start: number,
  end: number,
  pasted: string
) => value.slice(0, start) + pasted + value.slice(end);

/** Whether a custom style draws as written: text with no problems. */
export const fitsStyle = (css: unknown, scope: CustomStyleScope) =>
  typeof css === 'string' && customStyleIssues(css, scope).length === 0;

/**
 * What to change in a custom style, as "Custom style, line 3: Remove
 * url(…): …", at most `most` lines and one that counts the rest.
 */
export function styleProblems(
  css: unknown,
  scope: CustomStyleScope,
  label = 'Custom style',
  most = 5
): string[] {
  if (css === undefined || css === null || css === '') return [];
  const issues = customStyleIssues(css, scope);
  const lines = issues
    .slice(0, most)
    .map((issue) => `${label}, line ${issue.line}: ${issue.message}`);
  if (issues.length > most)
    lines.push(
      `${label}: ${issues.length - most} more ${issues.length - most === 1 ? 'thing' : 'things'} to change after these.`
    );
  return lines;
}

/**
 * Where line `line` (from 1) of `text` starts and ends, without its line
 * break, so the editor can select the line a problem is on. A line past
 * the end gives the end of the text.
 */
export function lineRange(text: string, line: number): [number, number] {
  let start = 0;
  for (let at = 1; at < line; at++) {
    const next = text.indexOf('\n', start);
    if (next === -1) return [text.length, text.length];
    start = next + 1;
  }
  const end = text.indexOf('\n', start);
  return [start, end === -1 ? text.length : end];
}
