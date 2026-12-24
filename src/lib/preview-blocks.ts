/*
 * What the editor's preview draws while someone types: the sections as they
 * were a moment ago, so a key shows in its box before the page is drawn
 * again. Plain functions, so they run in tests (preview-blocks.test.ts).
 */

type Drawable = { id: string; type: string; props: unknown };

/** A section's settings to show at once, as `now` has them. */
export type ShowAtOnce = { id: string; props: unknown };

/**
 * The sections the preview draws: `later` (React's deferred copy of `now`)
 * while only words and settings differ, and `now` itself as soon as a
 * section is added, removed, copied or moved, since the page then moves
 * under the pointer and the keyboard. Words typed on the page itself
 * (`atOnce`) show at once too: their text box has just closed, and the old
 * words would show in its place for a moment.
 */
export function blocksToDraw<T extends Drawable>(
  now: readonly T[],
  later: readonly T[],
  atOnce?: ShowAtOnce | null
): readonly T[] {
  if (now === later) return now;
  const sameSections =
    now.length === later.length &&
    now.every(
      (block, i) => block.id === later[i].id && block.type === later[i].type
    );
  if (!sameSections) return now;
  if (atOnce) {
    const at = now.findIndex((block) => block.id === atOnce.id);
    if (
      at >= 0 &&
      now[at].props === atOnce.props &&
      later[at].props !== atOnce.props
    )
      return now;
  }
  return later;
}
