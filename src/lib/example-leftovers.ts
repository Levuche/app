/*
 * What a page still shows of the example it was started from (#583). A
 * copied example brings made-up words, links to example.com and pictures
 * from levuche.com's /examples/ (exampleCopy in example-start.ts). The
 * Publish screen and AI agents say which sections still hold them, so a
 * creator doesn't put a made-up brand live by mistake. A reminder, like
 * the one to add a Privacy policy: never a reason to hold back a publish.
 */
import { EXAMPLES } from '@levuche/ui';
import { blockPanel } from './blocks.ts';
import type { SiteSnapshot } from './db.ts';
import { SAMPLE_PICTURES_ORIGIN, exampleCopy } from './example-start.ts';

/** The kinds of example content a section can still show, in this order. */
export const LEFTOVER_KINDS = ['words', 'links', 'pictures'] as const;
export type LeftoverKind = (typeof LEFTOVER_KINDS)[number];

/** Each kind in a creator's words, to finish "… still has". */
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

/** Where every example's pictures are copied from. */
const SAMPLE_PICTURES = `${SAMPLE_PICTURES_ORIGIN}/examples/`;

/** The phone number examples write and message. */
const SAMPLE_PHONE = '12025550143';

/**
 * The shortest words counted as an example's own: a sentence or a line
 * someone wrote, not a label like "Join the newsletter" that a creator
 * would write the same way.
 */
const SENTENCE = 25;

const isWords = (value: string) =>
  value.length >= SENTENCE && /\s/.test(value) && !/^[a-z]+:/i.test(value);

interface Text {
  /** The setting it's typed in. */
  name: string;
  text: string;
}

/** Every piece of text in a block's settings, at any depth. */
function texts(value: unknown, name = '', found: Text[] = []): Text[] {
  if (typeof value === 'string') {
    if (value.trim()) found.push({ name, text: value.trim() });
  } else if (Array.isArray(value)) {
    for (const item of value) texts(item, name, found);
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) texts(item, key, found);
  }
  return found;
}

/**
 * Words an example wrote: a sentence, or a street address however short
 * (a map to a place that isn't the creator's).
 */
const isWritten = ({ name, text }: Text) => name === 'address' || isWords(text);

const isAddress = (value: string) => /^(https?|mailto|tel):/i.test(value);

let copied: { words: Set<string>; links: Set<string> } | undefined;

/**
 * Every sentence and every link an example copies onto a page, word for
 * word. Its sample video and its profiles (instagram.com/example) are
 * found by these alone; isSampleLink also finds a link to example.com
 * that was only half changed.
 */
function exampleContent() {
  if (!copied) {
    const all = EXAMPLES.flatMap((example) =>
      exampleCopy(example).flatMap((block) => texts(block.props))
    );
    copied = {
      words: new Set(all.filter(isWritten).map(({ text }) => text)),
      links: new Set(
        all
          .map(({ text }) => text)
          .filter(
            (text) => isAddress(text) && !text.startsWith(SAMPLE_PICTURES)
          )
      ),
    };
  }
  return copied;
}

/** Whether a link or handle is one an example made up. */
function isSampleLink(value: string): boolean {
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
export function blockLeftovers(props: unknown): LeftoverKind[] {
  const found = new Set<LeftoverKind>();
  const { words, links } = exampleContent();
  for (const { text } of texts(props)) {
    if (text.startsWith(SAMPLE_PICTURES)) found.add('pictures');
    else if (links.has(text) || isSampleLink(text)) found.add('links');
    else if (words.has(text)) found.add('words');
  }
  return LEFTOVER_KINDS.filter((kind) => found.has(kind));
}

/** The draft's sections that still show an example's content, in order. */
export function exampleLeftovers(draft: SiteSnapshot): ExampleLeftover[] {
  return draft.pages.flatMap((page) =>
    page.blocks.flatMap((block) => {
      const what = blockLeftovers(block.props);
      return what.length
        ? [
            {
              blockId: block.id,
              label: blockPanel(block.type)?.label ?? block.type,
              what,
            },
          ]
        : [];
    })
  );
}

/** "made-up words, sample links and sample pictures". */
export function leftoverWords(what: readonly LeftoverKind[]): string {
  const said = what.map((kind) => LEFTOVER_WORDS[kind]);
  return said.length > 1
    ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}`
    : (said[0] ?? '');
}
