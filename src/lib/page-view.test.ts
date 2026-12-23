import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readScreen,
  readScrollMessage,
  readShown,
  SCROLL_TO,
  SCROLLED,
  scrollShare,
  scrollTopFor,
  VIEW_FRAME_SANDBOX,
  viewFramePath,
  viewPath,
} from './page-view.ts';

test('the screen reads the draft, the live version or a version number', () => {
  assert.equal(readShown('draft'), 'draft');
  assert.equal(readShown('live'), 'live');
  assert.equal(readShown('12'), 12);
  assert.equal(readShown(['3', '4']), 3);
  for (const bad of [undefined, '', '0', '-1', '1.5', '01', 'v2', '1e3'])
    assert.equal(readShown(bad), null, String(bad));
  assert.equal(readShown('1234567890'), null);
});

test('its addresses: the screen, and the frame at a page or a policy', () => {
  const id = 'a'.repeat(24);
  assert.equal(viewPath(id), `/sites/${id}/view`);
  assert.equal(viewPath(id, 'live'), `/sites/${id}/view?show=live`);
  assert.equal(viewPath(id, 7), `/sites/${id}/view?show=7`);
  assert.equal(viewFramePath(id, 'draft'), `/view/${id}/draft`);
  assert.equal(viewFramePath(id, 7, 'privacy'), `/view/${id}/7/privacy`);
});

test('the frame never shares the app’s origin, sends forms or moves the screen', () => {
  assert.doesNotMatch(
    VIEW_FRAME_SANDBOX,
    /allow-same-origin|allow-forms|allow-top-navigation/
  );
});

test('the screen size is the phone unless a tablet or computer is asked', () => {
  assert.equal(readScreen(undefined), 'phone');
  assert.equal(readScreen('tablet'), 'tablet');
  assert.equal(readScreen('desktop'), 'desktop');
  assert.equal(readScreen('huge'), 'phone');
});

test('two frames scroll together by the share of the way down', () => {
  assert.equal(scrollShare(0, 2000, 600), 0);
  assert.equal(scrollShare(700, 2000, 600), 0.5);
  assert.equal(scrollShare(5000, 2000, 600), 1);
  assert.equal(scrollShare(10, 500, 600), 0, 'a page that can’t scroll');
  // Half way down a longer page is further, in pixels.
  assert.equal(scrollTopFor(0.5, 3600, 600), 1500);
  assert.equal(scrollTopFor(1, 500, 600), 0);
});

test('a scroll message is only a number from 0 to 1, of the kind asked', () => {
  assert.equal(
    readScrollMessage({ type: SCROLLED, share: 0.25 }, SCROLLED),
    0.25
  );
  assert.equal(readScrollMessage({ type: SCROLLED, share: 3 }, SCROLLED), 1);
  assert.equal(
    readScrollMessage({ type: SCROLL_TO, share: 0.5 }, SCROLLED),
    null
  );
  for (const bad of [
    null,
    'scrolled',
    { type: SCROLLED },
    { type: SCROLLED, share: '0.5' },
    { type: SCROLLED, share: Number.NaN },
  ])
    assert.equal(readScrollMessage(bad, SCROLLED), null);
});
