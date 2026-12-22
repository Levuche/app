// Several font files added at once (font-batch.ts): one refused file
// doesn't stop the rest, and the creator is told which went in. Run with
// `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SiteFontFace } from '@levuche/ui';

const { addFontFiles, fontBatchWords } = await import('./font-batch.ts');
const { ownFontNames } = await import('./design.ts');

const face = (family: string, weight: number): SiteFontFace => ({
  family,
  // A kept font's address, as fonts.levuche.page serves it.
  src: `https://fonts.levuche.page/u/00000000-0000-4000-8000-${String(weight).padStart(12, '0')}.woff2`,
  format: 'woff2',
  weight,
  weightTo: weight,
  style: 'normal',
});
const named = (one: SiteFontFace) => `${one.family} ${one.weight}`;

test('a refused file in a batch doesn’t stop the files after it', async () => {
  const files = [
    { name: 'a.woff2' },
    { name: 'long-name.ttf' },
    { name: 'b.woff2' },
    { name: 'offline.ttf' },
    { name: 'c.woff2' },
  ];
  const sent: string[] = [];
  const batch = await addFontFiles(
    {},
    files,
    async (file) => {
      sent.push(file.name);
      if (file.name === 'long-name.ttf')
        return { error: 'This font doesn’t give a name that can be used.' };
      if (file.name === 'offline.ttf') throw new Error('network');
      return { ok: face('Test Sans', sent.length * 100) };
    },
    named
  );
  // Every file had its turn, in order.
  assert.deepEqual(
    sent,
    files.map((file) => file.name)
  );
  assert.deepEqual(batch.added, [
    'Test Sans 100',
    'Test Sans 300',
    'Test Sans 500',
  ]);
  assert.deepEqual(batch.refused, [
    {
      file: 'long-name.ttf',
      why: 'This font doesn’t give a name that can be used.',
    },
    { file: 'offline.ttf', why: 'The font couldn’t be sent. Try again.' },
  ]);
  assert.deepEqual(ownFontNames(batch.design), ['Test Sans']);
  assert.equal(batch.design.fonts?.length, 3);
  const words = fontBatchWords(batch);
  assert.equal(words.error, true);
  assert.equal(
    words.text,
    'Test Sans 100, Test Sans 300, Test Sans 500 are added. Pick them for headings or words above. Not added: long-name.ttf: This font doesn’t give a name that can be used. offline.ttf: The font couldn’t be sent. Try again.'
  );
});

test('what the form says: all added, one refused alone, or none of several', () => {
  assert.deepEqual(
    fontBatchWords({ added: ['Inter Bold (700)'], refused: [] }),
    {
      error: false,
      text: 'Inter Bold (700) is added. Pick it for headings or words above.',
    }
  );
  // One file alone needs no file name before its reason.
  assert.deepEqual(
    fontBatchWords({
      added: [],
      refused: [{ file: 'a.ttf', why: 'This font file is damaged.' }],
    }),
    { error: true, text: 'This font file is damaged.' }
  );
  assert.deepEqual(
    fontBatchWords({
      added: [],
      refused: [
        { file: 'a.ttf', why: 'Damaged.' },
        { file: 'b.ttf', why: 'Too big.' },
      ],
    }),
    { error: true, text: 'a.ttf: Damaged. b.ttf: Too big.' }
  );
});
