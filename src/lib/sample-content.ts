/*
 * Telling an example's content from a creator's own (#583), light enough
 * for the editor: the kinds, their words, and the check of one section's
 * settings against the sentences and links known to be an example's.
 * Which those are comes from the server (example-leftovers.ts), so the
 * examples themselves never ship to the browser.
 */
import { blockPanel } from './blocks.ts';
import { PRODUCTION_WEBSITE_URL } from './site.ts';

/** The kinds of example content a section can still show, in this order. */
export const LEFTOVER_KINDS = ['words', 'links', 'pictures'] as const;
export type LeftoverKind = (typeof LEFTOVER_KINDS)[number];

/** Each kind in a creator's words. */
export const LEFTOVER_WORDS: Record<LeftoverKind, string> = {
  words: 'made-up words',
  links: 'sample links',
  pictures: 'sample pictures',
};

export interface ExampleLeftover {
  /** The section to change. */
  blockId: string;
  /** The section's name in the editor. */
  label: string;
  /** What it still shows of an example, in LEFTOVER_KINDS' order. */
  what: LeftoverKind[];
}

/**
 * The sentences and links that are word for word an example's: all of
 * them on the server, only the ones on this page in the editor.
 */
export interface KnownSample {
  words: ReadonlySet<string>;
  links: ReadonlySet<string>;
}

/**
 * Where every example's pictures are copied from: SAMPLE_PICTURES_ORIGIN
 * in example-start.ts, which the editor shouldn't load for this.
 */
export const SAMPLE_PICTURES = `${PRODUCTION_WEBSITE_URL}/examples/`;

/** The phone number examples write and message. */
const SAMPLE_PHONE = '12025550143';

/**
 * The shortest words counted as an example's own: a sentence or a line
 * someone wrote, not a label like "Join the newsletter" that a creator
 * would write the same way.
 */
const SENTENCE = 25;

export interface SettingText {
  /** The setting it's typed in. */
  name: string;
  text: string;
}

/** Every piece of text in a block's settings, at any depth. */
export function settingTexts(
  value: unknown,
  name = '',
  found: SettingText[] = []
): SettingText[] {
  if (typeof value === 'string') {
    if (value.trim()) found.push({ name, text: value.trim() });
  } else if (Array.isArray(value)) {
    for (const item of value) settingTexts(item, name, found);
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value))
      settingTexts(item, key, found);
  }
  return found;
}

/** A link, an email address or a phone number, as a setting keeps one. */
export const isAddress = (text: string) => /^(https?|mailto|tel):/i.test(text);

/**
 * Words someone wrote: a sentence, or a street address however short (a
 * map to a place that isn't the creator's).
 */
export const isWritten = ({ name, text }: SettingText) =>
  name === 'address' ||
  (text.length >= SENTENCE && /\s/.test(text) && !/^[a-z]+:/i.test(text));

/** Whether a link, address or number is one an example made up. */
export function isSampleLink(value: string): boolean {
  // A profile's handle typed alone, as a social tile keeps it.
  if (/^@?example$/i.test(value)) return true;
  if (/^(mailto:)?[^\s@/]+@example\.com$/i.test(value)) return true;
  if (value.replace(/\D/g, '') === SAMPLE_PHONE) return true;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(url.protocol)) return false;
  if (/(^|\.)example\.com$/i.test(url.hostname)) return true;
  // A message link to the sample number (wa.me/1202…, ?phone=1202…).
  return `${url.pathname}${url.search}`
    .replace(/\D/g, '')
    .includes(SAMPLE_PHONE);
}

/** What one block's settings still show of an example. */
export function sampleIn(props: unknown, known: KnownSample): LeftoverKind[] {
  const found = new Set<LeftoverKind>();
  for (const { text } of settingTexts(props)) {
    if (text.startsWith(SAMPLE_PICTURES)) found.add('pictures');
    else if (known.links.has(text) || isSampleLink(text)) found.add('links');
    else if (known.words.has(text)) found.add('words');
  }
  return LEFTOVER_KINDS.filter((kind) => found.has(kind));
}

/** The sections that still show an example's content, in order. */
export function leftoverSections(
  blocks: readonly { id: string; type: string; props: unknown }[],
  known: KnownSample
): ExampleLeftover[] {
  return blocks.flatMap((block) => {
    const what = sampleIn(block.props, known);
    return what.length
      ? [
          {
            blockId: block.id,
            label: blockPanel(block.type)?.label ?? block.type,
            what,
          },
        ]
      : [];
  });
}

/** "made-up words, sample links and sample pictures". */
export function leftoverWords(what: readonly LeftoverKind[]): string {
  const said = what.map((kind) => LEFTOVER_WORDS[kind]);
  return said.length > 1
    ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}`
    : (said[0] ?? '');
}
