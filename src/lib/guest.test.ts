import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  GUEST_NAME,
  isGuest,
  savePageHref,
  shownEmail,
  shownName,
} from './guest.ts';

test('only isAnonymous true is a guest', () => {
  assert.equal(isGuest({ isAnonymous: true }), true);
  assert.equal(isGuest({ isAnonymous: false }), false);
  assert.equal(isGuest({}), false);
  assert.equal(isGuest({ isAnonymous: null }), false);
  assert.equal(isGuest(null), false);
  assert.equal(isGuest(undefined), false);
});

test("a guest's placeholder email is never shown", () => {
  const guest = {
    isAnonymous: true,
    name: 'Guest',
    email: 'x1@anonymous.invalid',
  };
  assert.equal(shownEmail(guest), '');
  assert.equal(shownName(guest), GUEST_NAME);
  // The placeholder alone is hidden too, should a profile lack the flag.
  assert.equal(shownEmail({ email: 'x1@ANONYMOUS.invalid ' }), '');
  assert.equal(shownEmail({ email: ' sam@example.com ' }), 'sam@example.com');
  assert.equal(shownName({ name: ' Sam ' }), 'Sam');
  assert.equal(shownEmail(null), '');
  assert.equal(shownName(null), '');
});

test('Save my page opens the email step on the open page, or Your pages', () => {
  assert.equal(savePageHref('w1'), '/sites/w1/publish?save=1');
  assert.equal(savePageHref(null), '/');
  assert.equal(savePageHref(undefined), '/');
});
