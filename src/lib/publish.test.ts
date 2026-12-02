// The checks a draft passes before it's published (#21): sections, pictures
// that have gone, and colours too faint to read. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import type { SiteSnapshot } from './db.ts';

const {
  DESIGN_FIX,
  designProblems,
  draftFiles,
  MISSING_BACKGROUND,
  MISSING_PICTURE,
  ownFiles,
  publishProblems,
} = await import('./publish.ts');
const { lookDesign } = await import('./design.ts');
const { appUrl } = await import('./site.ts');
const { SITE_LOOK_NAMES } = await import('@levuche/ui');

const mine = '0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';
const gone = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

const draft = (
  theme: Record<string, unknown>,
  src = `${appUrl}/files/${mine}`
): SiteSnapshot => ({
  theme,
  pages: [
    {
      id: 'page-1',
      path: '',
      title: 'Home',
      frame: 'column',
      hidden: false,
      layouts: {},
      blocks: [{ id: 'block-1', type: 'site-image', props: { src } }],
    },
  ],
});

test("only this app's own pictures are looked up", () => {
  assert.deepEqual(
    ownFiles({
      src: `${appUrl}/files/${mine}`,
      items: [{ image: `${appUrl}/files/${mine}` }, { image: 'x' }],
      other: `https://example.com/files/${gone}`,
    }),
    [mine]
  );
  assert.deepEqual(ownFiles(undefined), []);
  assert.deepEqual(draftFiles(draft({})), [mine]);
});

test('a picture that has gone needs a fix, once looked up', () => {
  const problems = (kept?: Set<string>) =>
    publishProblems(draft({}), kept).find((fix) => fix.blockId === 'block-1')
      ?.problems ?? [];
  assert.ok(problems(new Set()).includes(MISSING_PICTURE));
  assert.ok(!problems(new Set([mine])).includes(MISSING_PICTURE));
  // Not looked up: not checked.
  assert.ok(!problems().includes(MISSING_PICTURE));
});

test('a background picture that has gone needs a fix in the design', () => {
  const picture = `${appUrl}/files/${gone}`;
  const withPicture = draft(
    { background: { type: 'image', src: picture } },
    'https://x.test/a.png'
  );
  assert.deepEqual(draftFiles(withPicture), [gone]);
  const design = (kept?: Set<string>) =>
    publishProblems(withPicture, kept).find((fix) => fix.label === DESIGN_FIX)
      ?.problems ?? [];
  assert.deepEqual(design(new Set()), [MISSING_BACKGROUND]);
  assert.deepEqual(design(new Set([gone])), []);
  assert.deepEqual(design(), []);
});

test('every ready-made look can be read', () => {
  assert.deepEqual(designProblems({}), []);
  for (const name of SITE_LOOK_NAMES)
    assert.deepEqual(designProblems(lookDesign(name)), [], name);
});

test('colours too faint to read hold the publish back, in plain words', () => {
  const faint = { colors: { bg: '#ffffff', text: '#eeeeee', link: '#eeeeee' } };
  const said = designProblems(faint);
  assert.ok(said.includes('Text on the page is too faint to read.'));
  assert.ok(said.includes('Links on the page are too faint to read.'));
  const fix = publishProblems(draft(faint), new Set([mine])).find(
    (one) => one.label === DESIGN_FIX
  );
  assert.equal(fix?.blockId, null);
  assert.deepEqual(fix?.problems, said);
});
