import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  toolsPolicyHeader,
  toolsScript,
  withTools,
} from '../sites/src/page-tools';
import { type ToolName, type ToolOn, TOOLS } from '../src/lib/page-tools';
import { expectNoA11yViolations } from './a11y';
import { expectCleanLayout } from './layout';
import {
  APP,
  livePage,
  newCreator,
  signInAs,
  SITES,
  teamPage,
} from './live-page';
import { picture } from './picture';

// Tools on a page (docs/SITES.md) as a visitor meets them, and an owner on a
// test page, in Chromium, Firefox and WebKit. The page itself comes from the
// sites Worker; its own domain, which nothing here can have, is answered by
// the test with the Worker's own functions, and every company's address with
// an empty script, so nothing leaves this computer.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

const card = (page: Page, tool: ToolName) =>
  page.locator(`[data-tool="${tool}"]`);
const toast = (page: Page) => page.locator('[data-toast]');

test('a page never bought tries its tools on a test page', async ({
  page,
  request,
}, info) => {
  // Every company's address answers with an empty script, but for one that
  // an ad blocker would stop.
  const asked: string[] = [];
  await page.context().route(/^https:\/\//, (route) => {
    const { href } = new URL(route.request().url());
    if (route.request().resourceType() === 'script') asked.push(href);
    return href.includes('connect.facebook.net')
      ? route.abort('blockedbyclient')
      : route.fulfill({ contentType: 'text/javascript', body: '' });
  });
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/tools`);
  const box = page.locator('[data-tools-test]');
  await box.getByRole('button', { name: 'Make a test link' }).click();
  await expect(box).toContainText('Turn on a tool first');
  await picture(page, info, 'try-1-needs-a-tool', { at: box });

  for (const [tool, label] of [
    ['crisp', 'Website ID'],
    ['google-analytics', 'Measurement ID'],
    ['meta-pixel', 'Pixel ID'],
  ] as const) {
    const one = card(page, tool);
    await one.getByRole('button', { name: /^Set up / }).click();
    await one.getByRole('textbox', { name: label }).fill(TOOLS[tool].example);
    await one.getByRole('button', { name: 'Turn on', exact: true }).click();
    await expect(one).toHaveAttribute('data-tool-state', 'on');
  }
  await box.getByRole('button', { name: 'Make a test link' }).click();
  await expect(box).toHaveAttribute('data-tools-test', 'on');
  await expect(
    toast(page).filter({ hasText: 'Your test link is ready' })
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, info, 'tools-test-link');
  await picture(page, info, 'try-2-link', { at: box });
  const href = (await page.locator('[data-test-link]').innerText()).trim();

  // The page was never published: only the link shows it.
  const plain = await page.request.get(href.replace(/\?.*$/, ''));
  expect(plain.status()).toBe(404);
  asked.length = 0;
  await page.goto(href);
  expect(page.url()).not.toContain('try-tools');
  const strip = page.locator('#lv-test');
  const line = (tool: ToolName) =>
    strip.locator(`[data-test-tool="${tool}"] [data-how]`);
  await expect(line('google-analytics')).toHaveText(
    'Waiting for your yes to cookies.'
  );
  await expect(line('crisp')).toHaveText('Press the chat button to try it.');
  expect(asked).toEqual([]);
  // Each tool's line starts where the strip's title does.
  const left = async (what: Locator) => (await what.boundingBox())!.x;
  expect(await left(strip.locator('[data-test-tool="crisp"]'))).toBe(
    await left(strip.locator('#lv-test-title'))
  );
  await expectNoA11yViolations(page);
  await picture(page, info, 'try-3-asked', { view: true });

  await page.getByRole('button', { name: 'Yes, that’s fine' }).click();
  await expect(line('google-analytics')).toContainText('Loaded.');
  await expect(line('meta-pixel')).toContainText('It didn’t load.');
  expect(asked).toEqual(
    expect.arrayContaining([
      expect.stringContaining('googletagmanager.com/gtag/js?id=G-'),
    ])
  );
  await picture(page, info, 'try-4-loaded', { view: true });

  await page.getByRole('link', { name: 'Cookies and tools' }).click();
  await expect(
    page.getByRole('heading', { name: 'Cookies and tools on this page' })
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await picture(page, info, 'try-5-cookies-and-tools');
  await page.getByRole('button', { name: 'No, thanks' }).click();
  await expect(line('google-analytics')).toContainText('Off, because you said');

  await page.getByRole('link', { name: 'Leave the test page' }).click();
  await expect(strip).toHaveCount(0);

  // Stopped, the link shows nothing of the page.
  await page.goto(`${APP}/sites/${id}/tools`);
  await box.getByRole('button', { name: 'Stop the link' }).click();
  await expect(box).toHaveAttribute('data-tools-test', 'off');
  await page.goto(href);
  await expect(
    page.getByRole('heading', { name: 'This test page has ended' })
  ).toBeVisible();
  await picture(page, info, 'try-6-ended', { view: true });
});

const HOME = 'https://www.e2e-tools.example.com';
const on = (...tools: ToolName[]): ToolOn[] =>
  tools.map((tool) => ({ tool, value: TOOLS[tool].example }));

/**
 * Shows the live page at `HOME` with these tools, and gives the addresses of
 * other companies' scripts it asked for.
 */
async function atOwnDomain(page: Page, handle: string, tools: ToolOn[]) {
  const asked: string[] = [];
  const from = `${SITES}/${handle}`;
  await page.context().route(/^https:\/\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== HOME) {
      asked.push(url.href);
      return route.fulfill({ contentType: 'text/javascript', body: '' });
    }
    if (url.pathname === '/levuche/tools.js')
      return route.fulfill({
        contentType: 'text/javascript',
        body: toolsScript(),
      });
    const about = url.pathname === '/levuche/cookies';
    const live = await page.request.get(
      `${from}${about || url.pathname === '/' ? '' : url.pathname}`
    );
    const html = (await live.text()).replaceAll(from, HOME);
    return route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      headers: {
        'Content-Security-Policy': toolsPolicyHeader(
          live.headers()['content-security-policy'],
          tools,
          HOME
        ),
      },
      body: withTools(html, tools, HOME, { manage: about }),
    });
  });
  return asked;
}

test('a visitor is asked first, and a no loads nothing', async ({
  page,
  request,
}, info) => {
  await signInAs(page, newCreator());
  const { handle } = await livePage(page, request, 'Maya’s clay studio');
  const blocked: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy/.test(message.text()))
      blocked.push(message.text());
  });
  const asked = await atOwnDomain(
    page,
    handle,
    on('crisp', 'google-analytics', 'clarity', 'meta-pixel')
  );
  await page.goto(`${HOME}/?utm_source=ig&code=secret`);
  const box = page.getByRole('region', {
    name: 'Can this page use cookies?',
  });
  await expect(box).toBeVisible();
  expect(asked).toEqual([]);
  await expectNoA11yViolations(page);
  await picture(page, info, 'visitor-1-asked', { view: true });

  // Refusing is one press, and the page stays as it was.
  await box.getByRole('button', { name: 'No, thanks' }).click();
  await expect(box).toBeHidden();
  expect(asked).toEqual([]);
  await page.reload();
  await expect(box).toBeHidden();
  expect(asked).toEqual([]);

  // The chat button and the badge don't cover each other.
  const chat = page.getByRole('link', { name: /^Chat with us/ });
  await expect(chat).toBeVisible();
  const [one, other] = [
    (await chat.boundingBox())!,
    (await page.locator('[data-page-badge]').boundingBox())!,
  ];
  expect(one.y + one.height).toBeLessThanOrEqual(other.y);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await picture(page, info, 'visitor-2-chat', { view: true });

  // A change of mind, from the footer's link.
  await page.getByRole('link', { name: 'Cookies and tools' }).click();
  await expect(page).toHaveURL(`${HOME}/levuche/cookies`);
  await expect(box).toBeVisible();
  await expect(box).toContainText('You said no.');
  await picture(page, info, 'visitor-3-change');
  await box.getByText('Choose which').click();
  await box.getByText('Counting visits').click();
  await box.getByRole('button', { name: 'Save my choice' }).click();
  await expect(box).toContainText('Only what you chose is on.');
  await expect
    .poll(() => asked)
    .toEqual([
      expect.stringContaining('https://www.googletagmanager.com/gtag/js?id=G-'),
    ]);
  expect(blocked).toEqual([]);
});

test('a yes loads each tool, and codes in the address stay out', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { handle } = await livePage(page, request, 'Says yes');
  const tools: ToolName[] = [
    'google-analytics',
    'plausible',
    'clarity',
    'meta-pixel',
    'tiktok-pixel',
    'pinterest-tag',
  ];
  const blocked: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy/.test(message.text()))
      blocked.push(message.text());
  });
  const asked = await atOwnDomain(page, handle, on(...tools));
  await page.goto(`${HOME}/?utm_source=ig&code=secret`);
  await page.getByRole('button', { name: 'Yes, that’s fine' }).click();
  await expect.poll(() => asked.length).toBe(tools.length);
  expect(blocked).toEqual([]);
  await expect(page).toHaveURL(`${HOME}/?utm_source=ig`);

  // What's typed on the page reads as empty to a tool, and still shows.
  const read = await page.evaluate(() => {
    const form = document.createElement('form');
    form.innerHTML = '<input name="a" value="typed">';
    document.body.append(form);
    let heard = 0;
    document.addEventListener('input', () => (heard += 1), true);
    const input = form.querySelector('input')!;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return { value: input.value, heard };
  });
  expect(read).toEqual({ value: '', heard: 0 });
});

test('a browser that asks not to be tracked is listened to', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { handle } = await livePage(page, request, 'Not tracked');
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true })
  );
  const asked = await atOwnDomain(
    page,
    handle,
    on('google-analytics', 'plausible')
  );
  await page.goto(`${HOME}/levuche/cookies`);
  await expect(
    page.getByText('Your browser asks sites not to track you')
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Can this page use cookies?' })
  ).toBeHidden();
  expect(asked).toEqual([]);
});
