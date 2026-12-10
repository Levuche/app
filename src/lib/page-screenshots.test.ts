// Pictures of a page taken on the server (app#743): switched off with no
// secrets, one browser call per screen with them, and Cloudflare's refusals
// in words the agent can pass on. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cloudflareShooter,
  ScreenshotError,
  screenshotConfig,
  screenshotsOpen,
  SHOT_SIZES,
} from './page-screenshots.ts';

test('with no secrets the screenshots are switched off', () => {
  assert.equal(screenshotsOpen(screenshotConfig({})), false);
  assert.equal(
    screenshotsOpen(screenshotConfig({ SCREENSHOTS_ACCOUNT_ID: 'acct' })),
    false
  );
  assert.equal(
    screenshotsOpen(
      screenshotConfig({
        SCREENSHOTS_ACCOUNT_ID: ' ',
        SCREENSHOTS_API_TOKEN: 'tok',
      })
    ),
    false
  );
  assert.equal(cloudflareShooter(screenshotConfig({})), null);
});

test('each picture is one call to the browser service, at that screen’s size', async () => {
  const sent: { url: string; init: RequestInit }[] = [];
  const shoot = cloudflareShooter({
    accountId: 'acct',
    token: 'tok',
    fetch: (async (url: string, init: RequestInit) => {
      sent.push({ url: String(url), init });
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: { 'content-type': 'image/png' },
      });
    }) as typeof fetch,
  });
  assert.ok(shoot);
  const bytes = await shoot('https://maya.levuche.page', 'phone');
  assert.deepEqual([...bytes], [1, 2, 3]);
  assert.equal(sent.length, 1);
  assert.equal(
    sent[0].url,
    'https://api.cloudflare.com/client/v4/accounts/acct/browser-rendering/screenshot'
  );
  assert.equal(
    new Headers(sent[0].init.headers).get('authorization'),
    'Bearer tok'
  );
  const body = JSON.parse(String(sent[0].init.body));
  assert.equal(body.url, 'https://maya.levuche.page');
  assert.deepEqual(body.viewport, SHOT_SIZES.phone);
  assert.equal(body.screenshotOptions.fullPage, false);
});

test('a refusal comes back in words, never as a picture', async () => {
  const answer = (status: number, body: unknown) =>
    cloudflareShooter({
      accountId: 'acct',
      token: 'tok',
      fetch: (async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        })) as unknown as typeof fetch,
    })!;
  await assert.rejects(
    answer(403, { success: false, errors: [] })(
      'https://x.example',
      'computer'
    ),
    (error: unknown) =>
      error instanceof ScreenshotError &&
      error.status === 403 &&
      /Browser Rendering Edit/.test(error.message)
  );
  await assert.rejects(
    answer(429, {})('https://x.example', 'tablet'),
    (error: unknown) =>
      error instanceof ScreenshotError && /busy/.test(error.message)
  );
  await assert.rejects(
    answer(422, {
      success: false,
      errors: [{ message: 'Navigation timeout' }],
    })('https://x.example', 'phone'),
    (error: unknown) =>
      error instanceof ScreenshotError &&
      /Navigation timeout/.test(error.message)
  );
});
