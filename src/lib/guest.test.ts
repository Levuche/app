import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  emailFirst,
  GUEST_NAME,
  GUEST_WORDS,
  isGuest,
  isGuestGrant,
  newestOwnPage,
  savePageHref,
  shownEmail,
  shownName,
} from './guest.ts';
import { ACTIONS, type Action } from './permissions.ts';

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

test('Save my page opens the email step on the page', () => {
  assert.equal(savePageHref('w1'), '/sites/w1/publish?save=1');
});

test('away from a page, Save my page keeps the newest page they made (#1261)', () => {
  const page = (workspaceId: string, createdAt: string, isOwner = true) => ({
    workspaceId,
    createdAt,
    isOwner,
  });
  assert.equal(newestOwnPage([]), null);
  assert.equal(
    newestOwnPage([
      page('old', '2026-12-01 10:00:00'),
      page('new', '2026-12-20 10:00:00'),
      page('mid', '2026-12-10 10:00:00'),
      page('theirs', '2026-12-22 10:00:00', false),
    ]),
    'new'
  );
  assert.equal(newestOwnPage([page('theirs', '2026-12-22', false)]), null);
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

test('a guest gives an email before anything that spends, reaches people or goes public (#1275, #1276)', () => {
  const waits = (Object.keys(ACTIONS) as Action[]).filter(
    (action) => emailFirst({ guest: true }, action) !== null
  );
  assert.deepEqual(waits.sort(), [
    'buy',
    'cancelPurchase',
    'changeRole',
    'connectEmailTools',
    'connectPayouts',
    'invite',
    'manageAudience',
    'ownDomain',
    'pageTools',
    'publish',
    'receipts',
    'removeMember',
    'sell',
    'sendEvents',
    'verifySearch',
  ]);
  assert.equal(emailFirst({ guest: true }, 'sell'), GUEST_WORDS.selling);
  // Someone with an email is never asked for one, whatever the action.
  for (const action of Object.keys(ACTIONS) as Action[])
    assert.equal(emailFirst({ guest: false }, action), null, action);
});
