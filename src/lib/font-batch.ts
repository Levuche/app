/*
 * Several font files added at once from the Design tab (C11): each file is
 * sent and checked by itself, so one that's refused doesn't stop the ones
 * after it, and the creator is told which were added and which weren't,
 * with why. Plain functions, so the editor's form and tests share them.
 */
import type { SiteFontFace } from '@levuche/ui';
import { type PageDesign, withOwnFont } from './design.ts';

/** How one file's upload went: the face to add, or why it wasn't kept. */
export type FontSent = { ok: SiteFontFace } | { error: string };

export interface FontBatch {
  /** The design with every font that was kept. */
  design: PageDesign;
  /** Each font added, as "Inter Bold (700)". */
  added: string[];
  /** Each file that wasn't, with why. */
  refused: { file: string; why: string }[];
}

/**
 * Sends each of `files` in turn and adds the ones that are kept to
 * `design`. A file that's refused, or can't be sent, is noted and the next
 * one still goes.
 */
export async function addFontFiles<F extends { name: string }>(
  design: PageDesign,
  files: readonly F[],
  send: (file: F) => Promise<FontSent>,
  /** A kept font in words, as "Inter Bold (700)". */
  named: (face: SiteFontFace) => string
): Promise<FontBatch> {
  const batch: FontBatch = { design, added: [], refused: [] };
  for (const file of files) {
    const sent = await send(file).catch((): FontSent => ({
      error: 'The font couldn’t be sent. Try again.',
    }));
    if ('error' in sent) {
      batch.refused.push({ file: file.name, why: sent.error });
      continue;
    }
    batch.design = withOwnFont(batch.design, sent.ok);
    batch.added.push(named(sent.ok));
  }
  return batch;
}

/** What the form says once a batch is through. */
export function fontBatchWords(batch: Pick<FontBatch, 'added' | 'refused'>): {
  error: boolean;
  text: string;
} {
  const { added, refused } = batch;
  const one = added.length + refused.length === 1;
  const kept = added.length
    ? `${added.join(', ')} ${added.length === 1 ? 'is' : 'are'} added. Pick ${added.length === 1 ? 'it' : 'them'} for headings or words above.`
    : '';
  if (!refused.length) return { error: false, text: kept };
  // One file alone needs no name before its reason.
  const not = one
    ? refused[0].why
    : refused.map(({ file, why }) => `${file}: ${why}`).join(' ');
  return {
    error: true,
    text: kept ? `${kept} Not added: ${not}` : not,
  };
}
