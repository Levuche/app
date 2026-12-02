// The ready background pictures (#3): every one is there, small enough to
// load quickly, and readable behind every look. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  BACKGROUND_PICTURES,
  backgroundPictureAddress,
  backgroundPictureId,
  backgroundPictureSmall,
} = await import('./background-pictures.ts');
const { isPictureAddress, readPicture } = await import('./pictures.ts');
const {
  designPageBackground,
  designPicture,
  lookDesign,
  readDesign,
  withPagePicture,
  withPictureCover,
  withScheme,
  PICTURE_COVERS,
} = await import('./design.ts');
const { designProblems, draftFiles } = await import('./publish.ts');
const { appUrl } = await import('./site.ts');
const { SITE_LOOK_NAMES } = await import('@levuche/ui');

const file = (path: string) =>
  new Uint8Array(readFileSync(new URL(`../../public${path}`, import.meta.url)));

test('every ready picture has its file and a small copy (#3)', () => {
  assert.ok(BACKGROUND_PICTURES.length >= 6);
  for (const { id } of BACKGROUND_PICTURES) {
    const full = file(`/backgrounds/${id}.webp`);
    assert.deepEqual(
      readPicture(full),
      { type: 'image/webp', width: 2000, height: 1250 },
      id
    );
    // Small enough not to hold up the page.
    assert.ok(full.length < 150 * 1024, `${id}: ${full.length} bytes`);
    const small = file(backgroundPictureSmall(id));
    assert.deepEqual(
      readPicture(small),
      { type: 'image/webp', width: 320, height: 200 },
      id
    );
  }
});

test('a ready picture is known by its address on the app, and only that', () => {
  for (const { id } of BACKGROUND_PICTURES) {
    const src = backgroundPictureAddress(id);
    assert.equal(src, `${appUrl}/backgrounds/${id}.webp`);
    assert.equal(backgroundPictureId(src), id);
    assert.ok(isPictureAddress(src));
  }
  for (const other of [
    `${appUrl}/backgrounds/nothing.webp`,
    `${appUrl}/backgrounds/dusk.webp?x=1`,
    `${appUrl}/backgrounds/small/dusk.webp`,
    `${appUrl}/backgrounds/../files/dusk.webp`,
    'https://example.com/backgrounds/dusk.webp',
    '/backgrounds/dusk.webp',
    undefined,
  ])
    assert.equal(backgroundPictureId(other), undefined, String(other));
});

test('every ready picture reads well behind every look, light and dark (#3)', () => {
  for (const name of SITE_LOOK_NAMES) {
    for (const scheme of ['light', 'dark', 'auto'] as const) {
      for (const { id } of BACKGROUND_PICTURES) {
        const at = `${name} ${scheme} ${id}`;
        const design = withPagePicture(
          withScheme(lookDesign(name), scheme),
          backgroundPictureAddress(id)
        );
        assert.equal(designPageBackground(design), 'picture', at);
        assert.equal(designPicture(design)?.src, backgroundPictureAddress(id));
        assert.deepEqual(designProblems(design), [], at);
        for (const cover of PICTURE_COVERS)
          assert.deepEqual(
            designProblems(withPictureCover(design, cover.id)),
            [],
            `${at} ${cover.id}`
          );
      }
    }
  }
});

test('a ready picture keeps the cover and part of the picture it replaces', () => {
  const first = withPictureCover(
    withPagePicture(lookDesign('clean'), backgroundPictureAddress('dusk')),
    'strong'
  );
  const next = withPagePicture(
    first,
    backgroundPictureAddress('night'),
    designPicture(first)
  );
  assert.equal(designPicture(next)?.dim, designPicture(first)?.dim);
  assert.equal(designPicture(next)?.position, designPicture(first)?.position);
});

test('a saved ready picture is read back, and is no upload to look for', () => {
  const design = withPagePicture(
    lookDesign('clean'),
    backgroundPictureAddress('dunes')
  );
  const read = readDesign(JSON.parse(JSON.stringify(design)));
  assert.equal(designPicture(read)?.src, backgroundPictureAddress('dunes'));
  assert.deepEqual(draftFiles({ theme: design, pages: [] } as never), []);
});
