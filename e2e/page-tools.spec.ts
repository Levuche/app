import { join } from 'node:path';
import { expect, type Page, type TestInfo, test } from '@playwright/test';
import {
  toolsPolicyHeader,
  toolsScript,
  withTools,
} from '../sites/src/page-tools';
import { type ToolName, type ToolOn, TOOLS } from '../src/lib/page-tools';
import { expectNoA11yViolations } from './a11y';
import { expectCleanLayout, findLayoutProblems } from './layout';
import {
  APP,
  livePage,
  newCreator,
  setRole,
  signInAs,
  SITES,
  teamPage,
} from './live-page';

// Tools on a page (docs/SITES.md): the owner's screen, the team's stops, and
// what a visitor sees and is asked in a real browser. The page itself comes
// from the sites Worker; its own domain, which nothing here can have, is
// answered by the test with the Worker's own functions, and every company's
// address with an empty script, so nothing leaves this computer.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

const card = (page: Page, tool: ToolName) =>
  page.locator(`[data-tool="${tool}"]`);
const toast = (page: Page) => page.locator('[data-toast]');

/**
 * Kept with the help guides' pictures (ci.yml), so the screens can be looked
 * at without running a browser. `view` keeps to what fits on the screen, for
 * what floats over the page.
 */
async function picture(page: Page, info: TestInfo, name: string, view = false) {
  await page.screenshot({
    path: join(
      'test-results',
      'help-pictures',
      'tools',
      `${name}-${info.project.name}.png`
    ),
    fullPage: !view,
    animations: 'disabled',
  });
}

test('an owner turns tools on by their ID, off again and removes one', async ({
  page,
  request,
}, info) => {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/settings?open=tools`);
  await picture(page, info, 'owner-0-settings', true);
  await page.getByRole('link', { name: 'Choose tools' }).click();
  await expect(page).toHaveURL(`${APP}/sites/${id}/tools`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tools for your page' })
  ).toBeVisible();
  await expect(page.locator('[data-tools-domain]')).toContainText(
    'Tools run on your own domain'
  );
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, info, 'tools-none');
  await picture(page, info, 'owner-1-start');

  // The wrong ID says which one is needed, and keeps what was typed.
  const google = card(page, 'google-analytics');
  await google.getByRole('button', { name: 'Set up Google Analytics' }).click();
  const box = google.getByRole('textbox', { name: 'Measurement ID' });
  await picture(page, info, 'owner-2-set-up', true);
  await box.fill('GTM-ABC123');
  await google.getByRole('button', { name: 'Turn on' }).click();
  await expect(google).toContainText('That’s a Google Tag Manager ID');
  await expect(box).toHaveValue('GTM-ABC123');
  await expectNoA11yViolations(page);
  await picture(page, info, 'owner-3-wrong-id', true);

  // Its whole code works too: only the ID is kept.
  await box.fill(
    `<script async src="https://www.googletagmanager.com/gtag/js?id=G-AB12CD34EF"></script>`
  );
  await google.getByRole('button', { name: 'Turn on' }).click();
  await expect(
    toast(page).filter({ hasText: 'Google Analytics is on' })
  ).toBeVisible();
  await picture(page, info, 'owner-4-on-toast', true);
  await expect(google.locator('[data-tool-id]')).toHaveText('G-AB12CD34EF');
  await expect(google.locator('[data-chip]')).toHaveText(
    'Waiting for your domain'
  );
  await expect(
    google.getByRole('heading', { name: 'Google Analytics' })
  ).toBeFocused();

  // Clarity asks who the page is for first.
  const clarity = card(page, 'clarity');
  await clarity
    .getByRole('button', { name: 'Set up Microsoft Clarity' })
    .click();
  await clarity.getByRole('textbox', { name: 'Project ID' }).fill('ab12cd34ef');
  await clarity.getByRole('button', { name: 'Turn on' }).click();
  await expect(clarity).toContainText('Tick this to turn it on.');
  await picture(page, info, 'owner-5-clarity-tick', true);
  await clarity.getByText('My page isn’t for people under 18.').click();
  await clarity.getByRole('button', { name: 'Turn on' }).click();
  await expect(clarity.locator('[data-tool-id]')).toHaveText('ab12cd34ef');

  await google
    .getByRole('button', { name: 'Turn Google Analytics off' })
    .click();
  await expect(google.locator('[data-chip]')).toHaveText('Off');
  await expect(
    toast(page).filter({ hasText: 'Google Analytics is off' })
  ).toBeVisible();
  await picture(page, info, 'owner-6-off', true);
  // A new ID leaves it off.
  await google
    .getByRole('button', { name: 'Change the ID for Google Analytics' })
    .click();
  await google
    .getByRole('textbox', { name: 'Measurement ID' })
    .fill('G-ZZ12CD34EF');
  await google.getByRole('button', { name: 'Save ID' }).click();
  await expect(toast(page).filter({ hasText: 'ID changed' })).toBeVisible();
  await picture(page, info, 'owner-7-id-changed', true);
  await expect(google.locator('[data-tool-id]')).toHaveText('G-ZZ12CD34EF');
  await expect(google.locator('[data-chip]')).toHaveText('Off');
  await expect(page.locator('[data-tool-changes]')).toContainText(
    'Google Analytics got a new ID'
  );
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);
  await picture(page, info, 'owner-8-some-on');

  // Removing asks first.
  await clarity
    .getByRole('button', { name: 'Remove Microsoft Clarity' })
    .click();
  const ask = page.getByRole('dialog', { name: 'Remove Microsoft Clarity?' });
  await expect(ask).toBeVisible();
  await picture(page, info, 'owner-9-remove', true);
  await expectNoA11yViolations(page);
  await ask.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(clarity).toHaveAttribute('data-tool-state', 'none');
  await expect(
    toast(page).filter({ hasText: 'Microsoft Clarity removed' })
  ).toBeVisible();

  // Without a domain it can be asked for, once.
  await page
    .getByRole('button', { name: 'I want this without a domain' })
    .click();
  await expect(
    page.getByText('You’ve told us you’d like tools without a domain.')
  ).toBeVisible();
});

test('an editor sees what’s on and can’t change it', async ({
  page,
  request,
}, info) => {
  const owner = newCreator();
  const editor = newCreator();
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });
  await page.goto(`${APP}/sites/${id}/tools`);
  const crisp = card(page, 'crisp');
  await crisp.getByRole('button', { name: 'Set up Crisp chat' }).click();
  await crisp
    .getByRole('textbox', { name: 'Website ID' })
    .fill(TOOLS.crisp.example);
  await crisp.getByRole('button', { name: 'Turn on' }).click();
  await expect(crisp.locator('[data-tool-id]')).toHaveText(TOOLS.crisp.example);

  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}/tools`);
  await expect(crisp).toContainText('Waiting for your domain');
  await expect(page.locator('[data-tools] button')).toHaveCount(0);
  await expect(
    page.getByText('Only the owner and admins can change this page’s tools.')
  ).toBeVisible();

  await picture(page, info, 'team-2-editor');

  // An admin can.
  await setRole(request, id, editor, 'admin');
  await page.reload();
  await expect(
    crisp.getByRole('button', { name: 'Turn Crisp chat off' })
  ).toBeVisible();
});

test('the team stops a tool everywhere and starts it again', async ({
  page,
}, info) => {
  await signInAs(page, newCreator());
  expect((await page.goto(`${APP}/staff/tools`))?.status()).toBe(404);

  await signInAs(page, 'e2e-staff');
  await page.goto(`${APP}/staff/tools`);
  await expectNoA11yViolations(page);
  // Pinterest, which no other test here turns on.
  await page
    .getByLabel('What to stop')
    .selectOption({ label: 'Pinterest tag, on every page' });
  await page.getByLabel('Why').fill('A test');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('status').first()).toContainText('Stopped.');
  const stopped = page.locator('[data-tool-stop="tool:pinterest-tag"]');
  await expect(stopped).toContainText('Pinterest tag, on every page');
  await expectCleanLayout(page, info, 'staff-tools');
  await picture(page, info, 'team-1-stopped');
  await stopped
    .getByRole('button', { name: 'Start again: Pinterest tag, on every page' })
    .click();
  await expect(page.getByRole('status').first()).toHaveText('Started again.');
  await expect(stopped).toHaveCount(0);
});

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
  await picture(page, info, 'try-1-needs-a-tool', true);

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
  await picture(page, info, 'try-2-link', true);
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
  await expectNoA11yViolations(page);
  await picture(page, info, 'try-3-asked', true);

  await page.getByRole('button', { name: 'Yes, that’s fine' }).click();
  await expect(line('google-analytics')).toContainText('Loaded.');
  await expect(line('meta-pixel')).toContainText('It didn’t load.');
  expect(asked).toEqual(
    expect.arrayContaining([
      expect.stringContaining('googletagmanager.com/gtag/js?id=G-'),
    ])
  );
  await picture(page, info, 'try-4-loaded', true);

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
  await picture(page, info, 'try-6-ended', true);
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
  const { handle } = await livePage(page, request, 'Asks first');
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
  await picture(page, info, 'visitor-1-asked', true);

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
  await picture(page, info, 'visitor-2-chat', true);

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
