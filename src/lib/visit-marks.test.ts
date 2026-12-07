import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markedAddress, ownVisitHref, VIA_PARAM } from './visit-marks.ts';

test('the app’s own links to a page are marked as the creator’s visit', () => {
  assert.equal(
    ownVisitHref('maya.levuche.page'),
    'https://maya.levuche.page/?lv=self'
  );
  // The dev host keeps the handle in the path.
  assert.equal(
    ownVisitHref('sites-dev.levuche.com/maya'),
    'https://sites-dev.levuche.com/maya?lv=self'
  );
});

test('a QR code’s address is marked, and keeps what it had', () => {
  assert.equal(
    markedAddress('https://maya.levuche.page/go/spring', 'qr'),
    'https://maya.levuche.page/go/spring?lv=qr'
  );
  assert.equal(
    markedAddress('https://maya.levuche.page/?utm_source=ig', 'qr'),
    'https://maya.levuche.page/?utm_source=ig&lv=qr'
  );
  // Set once, never twice.
  assert.equal(
    markedAddress('https://maya.levuche.page/?lv=self', 'qr'),
    'https://maya.levuche.page/?lv=qr'
  );
  assert.equal(VIA_PARAM, 'lv');
});
