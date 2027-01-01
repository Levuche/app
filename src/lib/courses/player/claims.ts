/*
 * What a player says was watched, held to what can be true: nothing outside
 * the film, and no more film than the time that passed allows
 * (docs/COURSES.md, "The player"). Somebody determined can still fake it, so
 * it's no proof of anything. Plain functions.
 */
import { BLOCK_SECONDS } from '../watched.ts';

export interface Part {
  from: number;
  to: number;
}

/** The fastest speed the player offers (sites/src/player/logic.ts). */
export const MAX_SPEED = 2;
/** Messages come a little early or late: a quarter over the fastest speed. */
const SLACK = 1.25;
/** Parts in one message. A player with more sends the rest in the next. */
export const MAX_PARTS = 40;
/** Shorter than this is a jump through the film, not watching. */
const LEAST_PART = 0.5;
/** No film is longer. */
const DAY = 24 * 3600;

/** Seconds of film that could be watched in so long. */
export const canWatch = (milliseconds: number) =>
  Math.max(0, milliseconds / 1000) * MAX_SPEED * SLACK;

const number = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The parts in a message, or null when it isn't one of ours. */
export function readParts(value: unknown): Part[] | null {
  if (!Array.isArray(value) || value.length > MAX_PARTS) return null;
  const parts: Part[] = [];
  for (const one of value) {
    if (!Array.isArray(one) || one.length !== 2) return null;
    const [from, to] = one.map(number);
    if (from === null || to === null || from < 0) return null;
    parts.push({ from, to });
  }
  return parts;
}

/**
 * The parts that can be true, and how many seconds of film they are, counting
 * a part seen twice twice: that is what the video's host bills.
 */
export function possible(
  parts: readonly Part[],
  { length, budget }: { length: number | null; budget: number }
): { parts: Part[]; seconds: number } {
  let left = budget;
  // Each part also fills the 5 seconds it begins and ends in.
  let blocks = Math.floor(budget / BLOCK_SECONDS) + 2;
  let seconds = 0;
  const kept: Part[] = [];
  for (const { from, to } of parts) {
    const end = Math.min(to, length ?? DAY, from + left);
    if (end - from < LEAST_PART) continue;
    const fills =
      Math.ceil(end / BLOCK_SECONDS) - Math.floor(from / BLOCK_SECONDS);
    if (fills > blocks) break;
    blocks -= fills;
    left -= end - from;
    seconds += end - from;
    kept.push({ from, to: end });
  }
  return { parts: kept, seconds };
}

/** Where to start: where they stopped, or from the start when that was the end. */
export const startAt = (position: number, length: number | null): number =>
  length !== null && position >= Math.min(length - 5, length * 0.98)
    ? 0
    : Math.max(0, position);

/** The last second of it they've come to, whatever was left out before. */
export function furthestIn(bits: Uint8Array): number {
  for (let at = bits.length - 1; at >= 0; at--)
    if (bits[at]) return (at * 8 + (32 - Math.clz32(bits[at]))) * BLOCK_SECONDS;
  return 0;
}
