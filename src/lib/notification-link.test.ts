import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bellCount, notificationTarget } from './notification-link.ts';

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

test('the bell’s number stops at 99+', () => {
  assert.equal(bellCount(1), '1');
  assert.equal(bellCount(99), '99');
  assert.equal(bellCount(100), '99+');
});
