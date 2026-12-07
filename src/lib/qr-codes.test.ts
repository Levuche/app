import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { qrEncode, qrSvg } = await import('@levuche/ui');
const { qrDataAddress, qrTarget } = await import('./qr-codes.ts');

const at = 'https://maya.levuche.page/go/spring';

test('a QR code holds the address marked as a scan (#458)', () => {
  assert.equal(qrTarget(at), `${at}?lv=qr`);
  const svg = decodeURIComponent(
    qrDataAddress(at).replace('data:image/svg+xml;charset=utf-8,', '')
  );
  assert.equal(svg, qrSvg(qrEncode(`${at}?lv=qr`), { title: at }));
  assert.notEqual(svg, qrSvg(qrEncode(at), { title: at }));
  // Its title, what a screen reader says, is the plain address.
  assert.match(svg, new RegExp(`<title>${at}</title>`));
});
