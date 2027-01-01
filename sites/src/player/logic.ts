/*
 * What the player's script works out, apart from the page it draws
 * (player.ts): plain functions and one small store, tested in logic.test.ts.
 */
import type { FilmTrack } from './data.ts';

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
/** How often a playing film is told of. */
export const TELL_EVERY = 15_000;
/** As the Worker takes them (src/lib/courses/player/claims.ts, MAX_PARTS). */
export const MOST_PARTS = 40;
/** Kept while nobody can be told. An hour of jumping about is fewer. */
const KEPT_PARTS = 400;

export type Part = [from: number, to: number];

/* ------------------------------------------------- what was watched */

/** More than this between two looks at the clock of a film is a jump. */
const JUMP = 4;
const tenth = (time: number) => Math.round(time * 10) / 10;

/**
 * What was watched and isn't told yet. `at` is called with the film's time
 * while it plays, `cut` at every jump and pause. What is being told is set
 * apart (`take`) and comes back when nobody heard it (`failed`).
 */
export class Watched {
  waiting: Part[];
  private telling: Part[] = [];
  private last: number | null = null;

  constructor(waiting: readonly Part[] = []) {
    this.waiting = [...waiting];
  }

  at(time: number) {
    const from = this.last;
    this.last = time;
    if (from === null || time <= from || time - from > JUMP) return;
    const open = this.waiting.at(-1);
    if (open && Math.abs(open[1] - from) < 0.2) open[1] = tenth(time);
    else this.waiting.push([tenth(from), tenth(time)]);
  }

  cut() {
    this.last = null;
  }

  get busy() {
    return this.telling.length > 0;
  }

  take(): Part[] {
    this.telling = this.waiting.slice(0, MOST_PARTS);
    this.waiting = this.waiting.slice(MOST_PARTS);
    return this.telling;
  }
  heard() {
    this.telling = [];
  }
  failed() {
    this.waiting = tidy([...this.telling, ...this.waiting]);
    this.telling = [];
  }
  /** Everything nobody has answered for yet. */
  all(): Part[] {
    return tidy([...this.telling, ...this.waiting]);
  }
}

/** Parts that touch become one; of too many, the shortest go. */
export function tidy(parts: readonly Part[]): Part[] {
  const joined: Part[] = [];
  for (const [from, to] of parts) {
    const before = joined.at(-1);
    if (before && Math.abs(before[1] - from) < 0.2) before[1] = to;
    else joined.push([from, to]);
  }
  if (joined.length <= KEPT_PARTS) return joined;
  const least = joined.map(([from, to]) => to - from).sort((a, b) => b - a)[
    KEPT_PARTS - 1
  ];
  return joined.filter(([from, to]) => to - from >= least).slice(-KEPT_PARTS);
}

/** What was left untold when the page closed, as the tab keeps it. */
export interface Left {
  session: string;
  parts: Part[];
  position: number;
  /** When, by this computer's clock. */
  at: number;
}
export function readLeft(text: string | null): Left | null {
  try {
    const left = JSON.parse(text ?? 'null') as Left | null;
    return left &&
      typeof left.session === 'string' &&
      typeof left.position === 'number' &&
      typeof left.at === 'number' &&
      Array.isArray(left.parts) &&
      left.parts.length > 0
      ? { ...left, parts: left.parts.slice(0, MOST_PARTS) }
      : null;
  } catch {
    return null;
  }
}

/* --------------------------------------------------- moving about it */

/** Where a jump ends: inside the film, and not past what may be skipped. */
export function jumpTo(
  time: number,
  { length, holdAt }: { length: number; holdAt: number | null }
): { time: number; held: boolean } {
  const inside = Math.min(Math.max(0, time), Math.max(0, length - 0.1));
  return holdAt !== null && inside > holdAt
    ? { time: holdAt, held: true }
    : { time: inside, held: false };
}

export const chapterAt = <T extends { at: number }>(
  chapters: readonly T[],
  time: number
): T | null => chapters.findLast((one) => one.at <= time + 0.05) ?? null;

export type Act =
  | { t: 'play' | 'mute' | 'captions' | 'full' | 'window' }
  | { t: 'by'; seconds: number }
  | { t: 'volume'; by: number }
  | { t: 'speed'; by: 1 | -1 }
  /** A share of the film, 0 to 1. */
  | { t: 'share'; of: number };

/** What a key does, as people know it from other players. */
export function actOf(key: string): Act | null {
  switch (key) {
    case ' ':
    case 'k':
    case 'K':
      return { t: 'play' };
    case 'j':
    case 'J':
      return { t: 'by', seconds: -10 };
    case 'l':
    case 'L':
      return { t: 'by', seconds: 10 };
    case 'ArrowLeft':
      return { t: 'by', seconds: -5 };
    case 'ArrowRight':
      return { t: 'by', seconds: 5 };
    case 'ArrowUp':
      return { t: 'volume', by: 0.1 };
    case 'ArrowDown':
      return { t: 'volume', by: -0.1 };
    case 'm':
    case 'M':
      return { t: 'mute' };
    case 'c':
    case 'C':
      return { t: 'captions' };
    case 'f':
    case 'F':
      return { t: 'full' };
    case 'i':
    case 'I':
      return { t: 'window' };
    case '>':
      return { t: 'speed', by: 1 };
    case '<':
      return { t: 'speed', by: -1 };
    case 'Home':
      return { t: 'share', of: 0 };
    case 'End':
      return { t: 'share', of: 1 };
    default:
      return /^\d$/.test(key) ? { t: 'share', of: Number(key) / 10 } : null;
  }
}

/** The next speed up or down from any. */
export const speedFrom = (now: number, by: 1 | -1): number =>
  (by > 0
    ? SPEEDS.find((one) => one > now)
    : SPEEDS.findLast((one) => one < now)) ?? now;
export const readSpeed = (text: string | null): number =>
  SPEEDS.find((one) => `${one}` === text) ?? 1;

/* -------------------------------------------------------- time in words */

/** `1:05`, or `1:01:05` for a film of an hour and more. */
export function clockOf(seconds: number, length = seconds): string {
  const all = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, '0');
  const [h, m, s] = [
    Math.floor(all / 3600),
    Math.floor(all / 60) % 60,
    all % 60,
  ];
  return length >= 3600
    ? `${h}:${two(m)}:${two(s)}`
    : `${Math.floor(all / 60)}:${two(s)}`;
}

/** The same for somebody who hears it. */
export function spoken(seconds: number): string {
  const all = Math.max(0, Math.floor(seconds));
  const said = (
    [
      [Math.floor(all / 3600), 'hour'],
      [Math.floor(all / 60) % 60, 'minute'],
      [all % 60, 'second'],
    ] as const
  )
    .filter(([n]) => n > 0)
    .map(([n, name]) => `${n} ${name}${n === 1 ? '' : 's'}`);
  return said.join(' ') || '0 seconds';
}

/* ------------------------------------------------ how the film arrives */

/**
 * Apple's browsers play the stream themselves, and best. Everywhere else
 * hls.js plays it where it can, even where the browser says it could: only
 * then can somebody pick the quality.
 */
export function wayToPlay(browser: {
  sound: boolean;
  apple: boolean;
  plays: boolean;
  takesParts: boolean;
}): 'browser' | 'hls' | 'none' {
  if (browser.sound) return 'browser';
  if (browser.apple && browser.plays) return 'browser';
  if (browser.takesParts) return 'hls';
  return browser.plays ? 'browser' : 'none';
}

/** One choice for each height, the best first, each the clearest of its height. */
export function qualities(
  levels: readonly { height?: number; bitrate?: number }[]
): { level: number; label: string }[] {
  const best = new Map<number, number>();
  levels.forEach(({ height, bitrate = 0 }, at) => {
    if (!height) return;
    const was = best.get(height);
    if (was === undefined || bitrate > (levels[was].bitrate ?? 0))
      best.set(height, at);
  });
  return best.size < 2
    ? []
    : [...best]
        .sort(([a], [b]) => b - a)
        .map(([height, level]) => ({ level, label: `${height}p` }));
}

/** When to ask for a new address: ten minutes before, or halfway if short. */
export const renewAfter = (left: number): number =>
  Math.max(5, left > 1200 ? left - 600 : left / 2) * 1000;

/** How long to wait before the next try, after so many. */
export const waitFor = (tries: number): number =>
  Math.min(30_000, 1000 * 2 ** Math.min(tries, 5));

/* ----------------------------------------------------------- captions */

/**
 * The captions to show: what they picked before in this tab, `off` too; else
 * none. `first` is what the button turns on.
 */
export function captionsFor(
  tracks: readonly Pick<FilmTrack, 'language'>[],
  { kept, language }: { kept: string | null; language: string | null }
): { shown: number; first: number } {
  const near = (code: string | null) => {
    if (!code) return -1;
    const exact = tracks.findIndex((one) => one.language === code);
    return exact >= 0
      ? exact
      : tracks.findIndex(
          (one) => one.language.split('-')[0] === code.split('-')[0]
        );
  };
  const wanted = kept && kept !== 'off' ? near(kept) : -1;
  const first = Math.max(0, wanted >= 0 ? wanted : near(language));
  return { shown: wanted, first };
}

/* ------------------------------------------------------------- colour */

const parts = (hex: string) =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const light = (rgb: readonly number[]) => {
  const [r, g, b] = rgb.map((one) => {
    const c = one / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (one: string, other: string): number => {
  const [a, b] = [light(parts(one)), light(parts(other))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};

/**
 * The page's own colour, moved towards white or black until it can be told
 * from what it lies on (3 to 1), and the words that read on it.
 */
export function colourOn(
  accent: string | null,
  ground: string
): { colour: string; words: string } {
  const towards = light(parts(ground)) < 0.2 ? 255 : 0;
  let rgb = parts(accent ?? (towards ? '#ffffff' : '#171717'));
  const hex = () =>
    `#${rgb.map((one) => Math.round(one).toString(16).padStart(2, '0')).join('')}`;
  for (let i = 0; i < 40 && contrast(hex(), ground) < 3; i++)
    rgb = rgb.map((one) => one + (towards - one) * 0.08);
  const colour = hex();
  return {
    colour,
    words:
      contrast(colour, '#ffffff') >= contrast(colour, '#000000')
        ? '#ffffff'
        : '#000000',
  };
}
