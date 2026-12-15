/*
 * Settings that only matter once another is set (#177), so the editor
 * shows them only then: the words screen readers hear for the tick once
 * there's a tick, a turn's speed once there are words to turn. A hidden
 * setting keeps what it had; nothing is deleted. Plain data, so it runs
 * in the editor and in tests (field-shows.test.ts).
 */
import type { SettingField } from '@levuche/ui';

type Values = Record<string, unknown>;

const filled = (value: unknown) =>
  typeof value === 'string' ? value.trim() !== '' : value !== undefined;

/**
 * Each setting that depends on another: the setting it depends on (beside
 * it, in the same section, list item or group) and when it shows.
 */
const SHOWS_WITH: Record<string, [string, (value: unknown) => boolean]> = {
  verifiedLabel: ['verified', (on) => on === true],
  wordRingSpeed: ['wordRing', filled],
  sponsored: ['href', filled],
  nofollow: ['href', filled],
  featuredLabel: ['featured', (on) => on === true],
  downloadLabel: ['download', (on) => on === true],
  imageAlt: ['image', filled],
  mapStyle: ['showMap', (on) => on !== false],
  mapCaption: ['showMap', (on) => on !== false],
  subject: ['channel', (channel) => channel === 'email'],
};

/**
 * The setting `field` depends on among `fields`, if any. ui's own `when`
 * hint (Levuche/ui#133) comes first; `../name` (beside its group) isn't
 * followed here, so such a field always shows.
 */
export function dependsOn(
  field: SettingField,
  fields: readonly SettingField[]
): string | undefined {
  const hint = (field as { when?: { field?: unknown } }).when?.field;
  const name = typeof hint === 'string' ? hint : SHOWS_WITH[field.name]?.[0];
  return name && fields.some((f) => f.name === name) ? name : undefined;
}

/**
 * Whether `field` shows, given the values beside it. A field left out reads
 * as its default (a download button is on unless turned off). ui's `when`
 * (0.12.0) is `{ field, is: [values] }` or `{ field, filled: true }`.
 *
 * A field shows only while the setting it depends on shows too: a pattern's
 * grain size and drift hang on the pattern, which hangs on the Kind, so
 * they hide once the Kind is Video, though the pattern keeps its value.
 */
export function fieldShows(
  field: SettingField,
  fields: readonly SettingField[],
  values: Values,
  seen: ReadonlySet<string> = new Set()
): boolean {
  const on = dependsOn(field, fields);
  if (!on) return true;
  if (!meetsOwnCondition(field, on, fields, values)) return false;
  // A setting that (by mistake) depends on itself, round about, still shows.
  if (seen.has(field.name)) return true;
  const other = fields.find((f) => f.name === on)!;
  return fieldShows(other, fields, values, new Set(seen).add(field.name));
}

/** Whether the setting `field` depends on (`on`) has the value it needs. */
function meetsOwnCondition(
  field: SettingField,
  on: string,
  fields: readonly SettingField[],
  values: Values
): boolean {
  const other = fields.find((f) => f.name === on);
  const value =
    values[on] ?? (other && 'default' in other ? other.default : undefined);
  const hint = (field as { when?: { field?: unknown; is?: unknown } }).when;
  if (hint && typeof hint.field === 'string')
    return Array.isArray(hint.is)
      ? hint.is.includes(value)
      : filled(value) && value !== false;
  return SHOWS_WITH[field.name][1](value);
}
