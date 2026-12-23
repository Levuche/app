import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markedAddress } from './visit-marks.ts';
import { madeAnchor } from './section-anchor.ts';

test('a section’s made name comes from its id alone, safe in an address', () => {
  assert.equal(
    madeAnchor('7F3a91c2-44b0-4c0e-9d8e-0f1e2d3c4b5a'),
    's-7f3a91c244'
  );
  assert.match(madeAnchor('b_7Kq2'), /^s-[a-z0-9]+$/);
});

test('a section’s QR code keeps the section after Levuche’s marker', () => {
  assert.equal(
    markedAddress('sam.levuche.page/shop#s-7f3a91c244', 'qr'),
    'https://sam.levuche.page/shop?lv=qr#s-7f3a91c244'
  );
});
