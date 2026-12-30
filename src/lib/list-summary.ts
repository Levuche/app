import { type Say, sayFrom } from './app-words/say.ts';
import type { SettingField } from '@levuche/ui';

type Values = Record<string, unknown>;

const filled = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

/** An address as people read it: no https://, no trailing slash. */
export const shortLink = (href: string) =>
  href
    .trim()
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/^mailto:/i, '')
    .replace(/\/$/, '');

/** A choice's value in its option's own words. */
function choiceWords(field: SettingField, value: string) {
  return field.type === 'choice'
    ? (field.optionLabels?.[value] ?? value)
    : value;
}

/**
 * The line a list item is shown by when it's folded (#180): its first
 * words (a link's title), or else its address or choice, or else
 * "Link 2"; and a quieter second line with its address or choice, when
 * that isn't already the first.
 */
export function listItemSummary(
  fields: readonly SettingField[],
  item: unknown,
  fallback: string
): { title: string; detail?: string } {
  const values: Values =
    typeof item === 'object' && item !== null ? (item as Values) : {};
  const shown = (types: SettingField['type'][]) =>
    fields.filter(
      (field) => types.includes(field.type) && filled(values[field.name])
    );
  const words = (field: SettingField) => {
    const value = (values[field.name] as string).trim();
    return field.type === 'link'
      ? shortLink(value)
      : field.type === 'choice'
        ? choiceWords(field, value)
        : value.replace(/\s+/g, ' ');
  };
  const text = shown(['text', 'longText'])[0];
  const links = shown(['link']);
  const choices = shown(['choice']);
  const title = text ?? links[0] ?? choices[0];
  const detail = [...links, ...choices].find((field) => field !== title);
  return {
    title: title ? words(title) : fallback,
    detail: detail ? words(detail) : undefined,
  };
}

/** `items` with the one at `from` moved to `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number) {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Where the open item ends up when the one at `from` moves to `to`. */
export function openAfterMove(
  open: number | null,
  from: number,
  to: number
): number | null {
  if (open === null) return null;
  if (open === from) return to;
  if (from < open && to >= open) return open - 1;
  if (from > open && to <= open) return open + 1;
  return open;
}

/**
 * What a folded group says it holds (#181): its first words and how many
 * more are set ("Asha Rao · 2 more set"), or "Not set".
 */
export function groupSummary(
  fields: readonly SettingField[],
  value: unknown,
  say: Say = sayFrom(null)
) {
  const values: Values =
    typeof value === 'object' && value !== null ? (value as Values) : {};
  const set = fields.filter((field) => {
    const one = values[field.name];
    return one !== undefined && one !== null && one !== '' && one !== false;
  });
  if (!set.length) return say('Not set');
  const first = set.find(
    (field) =>
      (field.type === 'text' || field.type === 'longText') &&
      filled(values[field.name])
  );
  const more = set.length - (first ? 1 : 0);
  const count = first
    ? say('{count} more set', { count: more })
    : say('{count} set', { count: more });
  if (!first) return count;
  const words = (values[first.name] as string).trim().replace(/\s+/g, ' ');
  return more ? `${words} · ${count}` : words;
}
