/**
 * The editor's preview of a hover or tap (ui#318, #767). A creator who
 * picks what a section's links, card, buttons or rows do under the pointer,
 * or what a tap does, sees it at once on the section, without a pointer or
 * a phone: ui draws the hover on anything inside `data-hover-preview`, and
 * the tap with `press`. Nothing moves for a creator who asks for less
 * motion, as on the live page.
 */

export type HoverPreview = 'hover' | 'press';

/** The settings, on a section or the page's design, that a hover shows. */
const HOVER_NAMES = ['hover', 'cardHover', 'buttonHover', 'rowHover'] as const;

/** How long the preview shows after a pick, in milliseconds. */
export const HOVER_PREVIEW_MS = 1600;

const shows = (value: unknown) => typeof value === 'string' && value !== 'none';

/**
 * What to preview after a change from `before` to `after`: `press` when a
 * tap changed, `hover` when one of the hovers did, and null when neither
 * changed or the new choice is to stay still.
 */
export function hoverPreviewOf(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>
): HoverPreview | null {
  if (before.tap !== after.tap && shows(after.tap)) return 'press';
  return HOVER_NAMES.some(
    (name) => before[name] !== after[name] && shows(after[name])
  )
    ? 'hover'
    : null;
}
