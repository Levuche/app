/** The room left between two screens side by side, in the editor's pixels. */
export const SIDE_BY_SIDE_GAP = 12;

/**
 * How much the editor scales every screen it shows side by side (#733), so
 * that all of them, with the room between them, fit `room` pixels: never
 * above their own size, and never so small that the scale reads as nothing.
 */
export function sideBySideScale(
  room: number,
  widths: readonly number[],
  gap = SIDE_BY_SIDE_GAP
) {
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (total <= 0 || room <= 0) return 1;
  const left = room - gap * Math.max(0, widths.length - 1);
  return Math.min(1, Math.max(0.1, left / total));
}
