/*
 * What a page still shows of the example it was started from (#583). A
 * copied example brings made-up words, links to example.com and pictures
 * from levuche.com's /examples/ (exampleCopy in example-start.ts). The
 * Publish screen, the editor's Publish sheet and AI agents say which
 * sections still hold them, so a creator doesn't put a made-up brand live
 * by mistake. A reminder, like the one to add a Privacy policy: never a
 * reason to hold back a publish.
 *
 * This file reads every example, so only the server loads it. The editor
 * gets the few sentences and links found on its page (pageSample) and
 * checks its sections with sample-content.ts.
 */
import { EXAMPLES } from '@levuche/ui';
import type { SiteSnapshot } from './db.ts';
import { exampleCopy } from './example-start.ts';
import {
  isAddress,
  isWritten,
  leftoverSections,
  sampleIn,
  SAMPLE_PICTURES,
  settingTexts,
  type ExampleLeftover,
  type KnownSample,
  type LeftoverKind,
} from './sample-content.ts';

let copied: KnownSample | undefined;

/**
 * Every sentence and every link an example copies onto a page, word for
 * word. Its sample video and its profiles (instagram.com/example) are
 * found by these alone; isSampleLink also finds a link to example.com
 * that was only half changed.
 */
function exampleContent(): KnownSample {
  if (!copied) {
    const all = EXAMPLES.flatMap((example) =>
      exampleCopy(example).flatMap((block) => settingTexts(block.props))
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

/** What one block's settings still show of an example. */
export const blockLeftovers = (props: unknown): LeftoverKind[] =>
  sampleIn(props, exampleContent());

/** The draft's sections that still show an example's content, in order. */
export const exampleLeftovers = (draft: SiteSnapshot): ExampleLeftover[] =>
  draft.pages.flatMap((page) =>
    leftoverSections(page.blocks, exampleContent())
  );

/** What the editor needs to make the same list from its own sections. */
export interface PageSample {
  words: string[];
  links: string[];
}

/**
 * The sentences and links in these sections that are word for word an
 * example's, for the editor: with them, sample-content.ts finds what
 * exampleLeftovers finds, as the sections are changed.
 */
export function pageSample(blocks: readonly { props: unknown }[]): PageSample {
  const known = exampleContent();
  const texts = [
    ...new Set(
      blocks.flatMap((block) =>
        settingTexts(block.props).map(({ text }) => text)
      )
    ),
  ];
  return {
    words: texts.filter((text) => known.words.has(text)),
    links: texts.filter((text) => known.links.has(text)),
  };
}
