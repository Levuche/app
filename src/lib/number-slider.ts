import type { SettingField } from '@levuche/ui';

/** Places and other numbers a slider would only make harder to set. */
const NO_SLIDER = new Set(['lat', 'lng']);

/**
 * Whether a number in the editor is a slider with its value beside it
 * (#178): it has a range to slide along, and isn't a place's latitude or
 * longitude, which need exact decimals.
 */
export const slides = (field: SettingField) =>
  field.type === 'number' &&
  field.min !== undefined &&
  field.max !== undefined &&
  field.max > field.min &&
  !NO_SLIDER.has(field.name);
