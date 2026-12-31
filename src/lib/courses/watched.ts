/*
 * What a learner has watched of one film: one bit for each 5 seconds, so a
 * part seen twice counts once and two devices can be joined. 90 bytes for
 * an hour. Pure: the player's host, the app and the tests share it.
 */

/** How much of a film one bit stands for. */
export const BLOCK_SECONDS = 5;
/** Longer than any lesson: a day of film. */
const BLOCKS_MAX = (24 * 3600) / BLOCK_SECONDS;

/** The bits for these parts of a film, each from a second to a second. */
export function bitsOf(
  parts: readonly { from: number; to: number }[]
): Uint8Array {
  const blocks = new Set<number>();
  for (const { from, to } of parts) {
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) continue;
    const first = Math.max(0, Math.floor(from / BLOCK_SECONDS));
    const last = Math.min(BLOCKS_MAX, Math.ceil(to / BLOCK_SECONDS));
    for (let block = first; block < last; block++) blocks.add(block);
  }
  const bits = new Uint8Array(
    blocks.size ? Math.floor(Math.max(...blocks) / 8) + 1 : 0
  );
  for (const block of blocks) bits[block >> 3] |= 1 << (block & 7);
  return bits;
}

/** Both together. */
export function joinBits(one: Uint8Array, other: Uint8Array): Uint8Array {
  const [long, short] =
    one.length >= other.length ? [one, other] : [other, one];
  const both = Uint8Array.from(long);
  short.forEach((byte, i) => (both[i] |= byte));
  return both;
}

/** Different seconds watched, never more than the film is long. */
export function secondsIn(bits: Uint8Array, length?: number | null): number {
  let count = 0;
  for (let byte of bits) for (; byte; byte &= byte - 1) count++;
  const seconds = count * BLOCK_SECONDS;
  return length ? Math.min(seconds, length) : seconds;
}

/**
 * How much of several films was watched, 0 to 100, by their lengths. Null
 * when no length is known yet: then nobody can say.
 */
export function percentWatched(
  films: readonly { seconds: number | null; watched: number }[]
): number | null {
  if (!films.length || films.some((one) => !one.seconds)) return null;
  const all = films.reduce((sum, one) => sum + (one.seconds ?? 0), 0);
  const seen = films.reduce(
    (sum, one) => sum + Math.min(one.watched, one.seconds ?? 0),
    0
  );
  return Math.floor((100 * seen) / all);
}
