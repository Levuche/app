import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  GUEST_NAME,
  isGuest,
  isGuestGrant,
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

test("an agent's sign-in is a guest's by isAnonymous or the placeholder", () => {
  assert.equal(isGuestGrant({ isAnonymous: true }), true);
  assert.equal(isGuestGrant({ email: 'x@anonymous.invalid' }), true);
  assert.equal(isGuestGrant({ email: ' X@Anonymous.Invalid ' }), true);
  assert.equal(isGuestGrant({ email: 'maya@example.com' }), false);
  assert.equal(isGuestGrant({ isAnonymous: 'true', email: 7 }), false);
  assert.equal(isGuestGrant({}), false);
  assert.equal(isGuestGrant(null), false);
});
