/*
 * Captions: reads VTT and SRT, keeps only times and plain words, and writes
 * VTT of our own from them, so nothing somebody hid in a file (styles, tags,
 * notes) reaches a learner. Plain functions; a client file may import this.
 */
import { MAX_TEXT_BYTES } from './media-limits.ts';

/** One caption: when, in seconds, and its words, on one line or more. */
export interface Cue {
  start: number;
  end: number;
  text: string;
}

const MAX_CUES = 20_000;
const MAX_CUE_TEXT = 1000;
/** Longer than any video we take: a slip, or not a time at all. */
const MAX_SECONDS = 24 * 60 * 60;

const TIME = String.raw`(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})`;
const TIMES = new RegExp(String.raw`^\s*${TIME}\s*-->\s*${TIME}(?:\s|$)`);

const seconds = (h = '0', m: string, s: string, part: string) =>
  Number(h) * 3600 +
  Number(m) * 60 +
  Number(s) +
  Number(part.padEnd(3, '0')) / 1000;

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&nbsp;': ' ',
  '&lrm;': '\u200e',
  '&rlm;': '\u200f',
};

/** Words only: who speaks is kept as `Anna: `, every other tag goes. */
const plain = (text: string) =>
  text
    .slice(0, MAX_CUE_TEXT * 2)
    .replace(/<v(?:\.[^\s<>]*)?\s+([^<>]{1,80})>/g, '$1: ')
    .replace(/<[^<>]*>/g, '')
    .replace(/\{\\[^{}]*\}/g, '')
    .replace(/&(?:amp|lt|gt|nbsp|lrm|rlm);/g, (one) => ENTITIES[one])
    // eslint-disable-next-line no-control-regex -- they're what goes
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/g, '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_CUE_TEXT);

/**
 * The captions in a VTT or SRT text, in order of time. Null when there are
 * none to be read, it's too much, or it isn't UTF-8 (then its accents are
 * already lost).
 */
export function readCues(file: string): Cue[] | null {
  if (file.length > MAX_TEXT_BYTES || file.includes('\ufffd')) return null;
  const lines = file.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  const cues: Cue[] = [];
  for (let i = 0; i < lines.length; i++) {
    const at = lines[i].includes('-->') ? TIMES.exec(lines[i]) : null;
    if (!at) continue;
    const said: string[] = [];
    while (
      i + 1 < lines.length &&
      lines[i + 1].trim() &&
      !lines[i + 1].includes('-->')
    )
      said.push(lines[++i]);
    // Some files leave out the empty line: the next one's number is no word.
    if (
      lines[i + 1]?.includes('-->') &&
      /^\d+$/.test(said.at(-1)?.trim() ?? '')
    )
      said.pop();
    const start = seconds(at[1], at[2], at[3], at[4]);
    const end = seconds(at[5], at[6], at[7], at[8]);
    const text = plain(said.join('\n'));
    if (!text || end <= start || end > MAX_SECONDS) continue;
    if (cues.length >= MAX_CUES) return null;
    cues.push({ start, end, text });
  }
  return cues.length ? cues.sort((a, b) => a.start - b.start) : null;
}

const stamp = (time: number) => {
  const all = Math.round(time * 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(all / 3_600_000))}:${two(
    Math.floor(all / 60_000) % 60
  )}:${two(Math.floor(all / 1000) % 60)}.${String(all % 1000).padStart(3, '0')}`;
};

/** The same captions as a VTT file. */
export const cuesToVtt = (cues: readonly Cue[]): string =>
  [
    'WEBVTT',
    ...cues.map(
      ({ start, end, text }) =>
        `${stamp(start)} --> ${stamp(end)}\n${text
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          // An empty line would end the caption there.
          .replace(/\s*\n\s*/g, '\n')
          .trim()}`
    ),
  ].join('\n\n') + '\n';

/** A pause this long, or a paragraph this long, starts a new one. */
const PAUSE_SECONDS = 2;
const PARAGRAPH = 600;

/** What was said, as paragraphs to read, with an empty line between them. */
export function transcriptOf(cues: readonly Cue[]): string {
  const paragraphs: string[] = [];
  let now = '';
  let last = 0;
  for (const { start, end, text } of cues) {
    const ended = /[.!?…。！？।؟]["'”’)]?$/.test(now);
    if (
      now &&
      ended &&
      (start - last >= PAUSE_SECONDS || now.length > PARAGRAPH)
    ) {
      paragraphs.push(now);
      now = '';
    }
    now = `${now} ${text.replace(/\n/g, ' ')}`.trim();
    last = end;
  }
  return [...paragraphs, now].filter(Boolean).join('\n\n');
}

/** A typed transcript: plain text. Null when empty or too long. */
export function cleanTranscript(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const clean = text
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex -- they're what goes
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return clean && bytesOf(clean) <= MAX_TEXT_BYTES ? clean : null;
}

export const bytesOf = (text: string) => new TextEncoder().encode(text).length;
