import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BILLING_REDIRECTS,
  bellCount,
  notificationTarget,
} from './notification-link.ts';

const workspaceId = 'a'.repeat(24);
const target = (link: string | null, workspace: string | null = workspaceId) =>
  notificationTarget({ link, workspaceId: workspace });

test('a path in the app opens in the app', () => {
  assert.deepEqual(target(`/sites/${workspaceId}/answers`), {
    href: `/sites/${workspaceId}/answers`,
    inApp: true,
  });
});

test('Buildbase’s billing addresses open the page’s Payment row', () => {
  const payment = {
    href: `/sites/${workspaceId}/settings?open=payment#payment`,
    inApp: true,
  };
  assert.deepEqual(target('/settings/billing'), payment);
  assert.deepEqual(target('/settings/billing?invoice=1'), payment);
  assert.deepEqual(target('/account/billing', null), {
    href: '/',
    inApp: true,
  });
  // Only that address, not one that starts like it.
  assert.equal(target('/settings/billings')?.href, '/settings/billings');
});

test('another site opens as a full page', () => {
  assert.deepEqual(target('https://example.com/a'), {
    href: 'https://example.com/a',
    inApp: false,
  });
});

test('an address on this app opens in it, past the link check', () => {
  const origin = 'https://app.example.com';
  const checked = 'https://api.example.com/api/push-track/link/abc';
  const press = (url: string | null, from = origin) =>
    notificationTarget({ link: checked, url, workspaceId }, from);
  const orders = `/sites/${workspaceId}/selling/orders?order=o1`;
  assert.deepEqual(press(origin + orders), { href: orders, inApp: true });
  assert.deepEqual(press(`${origin}/settings/billing`), {
    href: `/sites/${workspaceId}/settings?open=payment#payment`,
    inApp: true,
  });
  // Another site, one that only starts like this one, a path that a browser
  // reads as another site, or no address: Buildbase's checked link.
  for (const url of [
    'https://example.com/a',
    `${origin}.example.net/a`,
    `${origin}//example.com`,
    'https://app.example.com@example.net/a',
    'not an address',
    null,
  ])
    assert.deepEqual(press(url), { href: checked, inApp: false }, String(url));
});

test('one sent without a link opens the screen it is about', () => {
  const press = (event: string, page: string | null = workspaceId) =>
    notificationTarget({ link: null, event, workspaceId: page });
  const page = `/sites/${workspaceId}`;
  for (const [event, href] of [
    ['selling:sale', `${page}/selling/orders`],
    ['booking.confirmed', `${page}/selling/bookings`],
    ['booking.requested', `${page}/selling/bookings`],
    ['workspace.member_added', page],
    ['workspace.invitation_accepted', `${page}/settings?open=team#team`],
  ])
    assert.deepEqual(press(event), { href, inApp: true }, event);
  // No page to open, or a page the person is no longer on.
  assert.equal(press('booking.confirmed', null), null);
  assert.equal(press('workspace.member_removed'), null);
  assert.equal(press('user.registered'), null);
  assert.equal(press('constructor'), null);
});

test('Buildbase’s billing addresses from a push open Your pages', () => {
  assert.deepEqual(
    BILLING_REDIRECTS.map((one) => [one.source, one.destination]),
    [
      ['/settings/billing', '/'],
      ['/account/billing', '/'],
    ]
  );
  // Never kept by a browser: the address may become a screen.
  assert.ok(BILLING_REDIRECTS.every((one) => one.permanent === false));
});

test('no link, a script or a disguised site opens nothing', () => {
  for (const link of [
    null,
    '',
    'javascript:alert(1)',
    'data:text/html,hi',
    '//example.com',
    '/\\example.com',
  ])
    assert.equal(target(link), null, String(link));
});

test('the bell’s number stops at 9+', () => {
  assert.equal(bellCount(1), '1');
  assert.equal(bellCount(9), '9');
  assert.equal(bellCount(10), '9+');
});
