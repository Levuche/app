// The web app manifest (#695): the file browsers read to add the app to a
// phone's home screen. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const inPublic = (path: string) =>
  readFileSync(new URL(`../../public${path}`, import.meta.url));

interface Icon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

test('the manifest names the app and every icon it lists is there at its size', () => {
  const manifest = JSON.parse(inPublic('/site.webmanifest').toString()) as {
    name: string;
    start_url: string;
    display: string;
    theme_color: string;
    icons: Icon[];
  };
  assert.equal(manifest.name, 'Levuche');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#24257A');
  // A phone needs 192 and 512 px, plain and maskable.
  assert.deepEqual(
    manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose ?? 'any'}`),
    ['192x192 any', '512x512 any', '192x192 maskable', '512x512 maskable']
  );
  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/png', icon.src);
    const file = inPublic(icon.src);
    // A PNG's width and height are the two numbers after its IHDR mark.
    assert.equal(file.toString('latin1', 12, 16), 'IHDR', icon.src);
    assert.equal(
      `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`,
      icon.sizes,
      icon.src
    );
  }
});
