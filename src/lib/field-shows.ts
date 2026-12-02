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
 * hint (ui 0.12.0) comes first; SHOWS_WITH covers settings without one. A
 * hint on a field in a group that names one beside the group (`../name`)
 * isn't found here, so that field always shows.
 */
export function dependsOn(
  field: SettingField,
  fields: readonly SettingField[]
): string | undefined {
  const name = field.when?.field ?? SHOWS_WITH[field.name]?.[0];
  return name && fields.some((f) => f.name === name) ? name : undefined;
}

/** Whether `field` shows, given the values beside it. */
export function fieldShows(
  field: SettingField,
  fields: readonly SettingField[],
  values: Values
): boolean {
  const on = dependsOn(field, fields);
  if (!on) return true;
  // A setting left unset counts as its default ("download" is on until
  // turned off).
  const other = fields.find((f) => f.name === on);
  const value =
    values[on] ?? (other && 'default' in other ? other.default : undefined);
  const hint = field.when;
  if (hint?.field === on) {
    // ui's hint: one of `is`, or filled in (`filled`).
    if (hint.is) return (hint.is as readonly unknown[]).includes(value);
    return filled(value) && value !== false;
  }
  return SHOWS_WITH[field.name][1](value);
}
