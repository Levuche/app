import { type BrowserContext, expect, test } from '@playwright/test';
import { APP, MOCK } from './live-page';

// Global Privacy Control, a browser setting that says no to tracking
// (src/lib/privacy-signal.ts), on the sign-in screen anyone can open. The
// stand-in Buildbase answers that an ad tag is attached, so there is
// something to ask about. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

/** Has an ad tag to ask about. No tag loads here. */
const withAdTag = (context: BrowserContext) =>
  context.route(
    (one) => one.origin === MOCK && one.pathname.endsWith('/tracking'),
    (route) =>
      route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: {
          success: true,
          data: {
            enabled: true,
            scripts: [],
            consent: { manifest: [{ key: 'ads', category: 'marketing' }] },
          },
        },
      })
  );

const sendSignal = (context: BrowserContext) =>
  context.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
      get: () => true,
    })
  );

const answer = async (context: BrowserContext) =>
  (await context.cookies()).find(({ name }) => name === 'bb_consent')?.value;

test('without the signal, the cookie banner asks', async ({
  page,
  context,
}) => {
  await withAdTag(context);
  await page.goto(APP);
  await expect(
    page.getByRole('region', { name: 'Cookie consent' })
  ).toBeVisible();
  expect(await answer(context)).toBeUndefined();
});

test('with it, the answer is no and nothing asks', async ({
  page,
  context,
}) => {
  await withAdTag(context);
  await sendSignal(context);
  const told = page.waitForResponse((one) => one.url().includes('/tracking'));
  await page.goto(APP);
  await told;
  await expect.poll(() => answer(context)).toBe('v1.a0.m0');
  await expect(
    page.getByRole('region', { name: 'Cookie consent' })
  ).toHaveCount(0);
});

test('a yes the visitor gave stands', async ({ page, context }) => {
  await withAdTag(context);
  await sendSignal(context);
  await context.addCookies([
    { name: 'bb_consent', value: 'v1.a1.m1', url: APP },
  ]);
  const told = page.waitForResponse((one) => one.url().includes('/tracking'));
  await page.goto(APP);
  await told;
  await page.waitForLoadState('networkidle');
  expect(await answer(context)).toBe('v1.a1.m1');
});
