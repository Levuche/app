/*
 * The page's sizes in words (#706): Small, Medium and Large for the content
 * width, the space between sections and the two kinds of corners, in place
 * of pixels, with Custom for an exact number. Only how the Design tab asks:
 * the design still keeps pixels (C18), so a page saved before reads as the
 * word that matches, or as Custom, and draws the same.
 */
import {
  designSizing,
  type PageDesign,
  sizingFields,
  type SizingKey,
  withSizing,
} from './design.ts';

export const SIZE_STEPS = ['small', 'medium', 'large'] as const;
export type SizeStep = (typeof SIZE_STEPS)[number];
export const STEP_NAMES: Record<SizeStep | 'custom', string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  custom: 'Custom',
};

type Frame = 'beside' | 'column';

/** Small, medium and large, in px. */
type Steps = readonly [number, number, number];

/**
 * Each size's three steps. The page's usual size is always one of them
 * (usualSizing; size-steps.test.ts): the middle width and gap, and the
 * corners of the look's own shape. 48 px, the most ui takes, is fully round
 * on a button.
 */
const STEPS: Record<SizingKey, Record<Frame, Steps>> = {
  width: { column: [480, 576, 768], beside: [960, 1152, 1344] },
  sectionGap: { column: [12, 24, 40], beside: [8, 16, 32] },
  radius: { column: [4, 16, 28], beside: [4, 16, 28] },
  buttonRadius: { column: [4, 12, 48], beside: [4, 12, 48] },
};

/** What the panel says about each, with no numbers in it. */
export const SIZE_HELP: Record<SizingKey, string> = {
  width:
    'How wide the page grows on a big screen. Phones always use their whole width.',
  sectionGap: 'Small for a tight page, large for an airy one.',
  radius:
    'How round cards and tiles are. A section with its own corners keeps them.',
  buttonRadius: 'How round buttons are. Large is round at both ends.',
};

/** The page's size now, its own or the usual one. */
function sizeNow(design: PageDesign, frame: Frame, key: SizingKey): number {
  const usual = sizingFields(design, frame).find((one) => one.name === key)!
    .default as number;
  return designSizing(design)[key] ?? usual;
}

/** The word for a size as it is now; Custom when no step matches it. */
export function sizeStep(
  design: PageDesign,
  frame: Frame,
  key: SizingKey
): SizeStep | 'custom' {
  const at = STEPS[key][frame].indexOf(sizeNow(design, frame, key));
  return SIZE_STEPS[at] ?? 'custom';
}

/**
 * The design with a size set by its word. The step the page has anyway
 * saves nothing, so the size still follows the look and the layout.
 */
export function withSizeStep(
  design: PageDesign,
  frame: Frame,
  key: SizingKey,
  step: SizeStep
): PageDesign {
  const plain = withSizing(design, key, undefined);
  return sizeStep(plain, frame, key) === step
    ? plain
    : withSizing(design, key, STEPS[key][frame][SIZE_STEPS.indexOf(step)]);
}
