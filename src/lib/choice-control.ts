/*
 * How a single choice setting is drawn (#176): the smallest control that
 * shows every option at once. Plain data, so it runs in the editor and in
 * tests (choice-control.test.ts covers every section's choices).
 */
import type { ChoiceValue, SettingField } from '@levuche/ui';

type ChoiceField = Extract<SettingField, { type: 'choice' }>;

/**
 * - segments: a row of buttons with the options' names (a few short ones)
 * - icons: a row of buttons, each a small drawing of its option
 * - swatches: a row of colours drawn from the page's own theme
 * - select: the browser's list, for many or long options
 * - many: any number of options (multiple), drawn as checkboxes
 */
export type ChoiceControl =
  'segments' | 'icons' | 'swatches' | 'select' | 'many';

/** Choices drawn as a small picture of each option (option-icons.tsx). */
export const ICON_CHOICES = new Set([
  'align',
  'radius',
  'shadow',
  'avatarShape',
  'ratio',
  'postRatio',
  'buttonVariant',
]);

/** Choices of a colour from the page's theme. */
export const SWATCH_CHOICES = new Set(['tone', 'nameColor', 'titleColor']);

/** At most this many buttons with names fit in a row, */
const MAX_SEGMENTS = 4;
/** each name this long at most, */
const MAX_NAME = 14;
/** and all the names together this long. */
const MAX_NAMES = 30;
/** Pictures are smaller, so more of them fit. */
const MAX_ICONS = 7;

/** An option's name: its label when the field gives one. */
export const optionName = (field: ChoiceField, option: ChoiceValue) =>
  field.optionLabels?.[String(option)] ?? String(option);

/** Whether the choice offers "Auto" (unset) first: it has no default. */
export const offersAuto = (field: ChoiceField) => field.default === undefined;

/** ui's control hints (SETTING_CONTROLS) as the editor draws them. */
const UI_CONTROLS: Record<string, Exclude<ChoiceControl, 'many'>> = {
  segments: 'segments',
  swatches: 'swatches',
  tiles: 'icons',
  icons: 'icons',
  menu: 'select',
  select: 'select',
  // Chips are for picking several; a single choice gets a row of names.
  chips: 'segments',
};

export function choiceControl(field: ChoiceField): ChoiceControl {
  if (field.multiple) return 'many';
  // ui's own hint (Levuche/ui#133), in ui's words.
  const hint = UI_CONTROLS[String((field as { control?: unknown }).control)];
  if (hint) return hint;
  const count = field.options.length + (offersAuto(field) ? 1 : 0);
  if (SWATCH_CHOICES.has(field.name) && count <= 9) return 'swatches';
  if (ICON_CHOICES.has(field.name) && count <= MAX_ICONS) return 'icons';
  const names = field.options.map((option) => optionName(field, option));
  const short =
    names.every((name) => name.length <= MAX_NAME) &&
    names.join('').length <= MAX_NAMES;
  return short && count <= MAX_SEGMENTS ? 'segments' : 'select';
}
