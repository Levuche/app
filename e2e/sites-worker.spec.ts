import { expect, test } from '@playwright/test';
import { d1 } from './database';
import {
  APP,
  livePage,
  MOCK,
  newCreator,
  newHandle,
  signInAs,
  SITES,
} from './live-page';

// The levuche.page Worker (sites/) in the end-to-end run (#185):
// playwright.config.ts starts it with wrangler dev on port 3102, sharing
// the app's local D1 database, with the handle as the first part of the
// path (SITES_PATH_HOST=localhost), as the dev Worker takes it. Skipped on a
// deployed preview, which has no Worker of its own.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

test('a live page’s head says its language and whether it is dark (#252, #285)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Head of the page');
  const head = async () => {
    const html = await (await request.get(`${SITES}/${handle}`)).text();
    return {
      lang: html.match(/<html lang="([^"]*)"/)?.[1],
      scheme: html.match(/<meta name="color-scheme" content="([^"]*)"/)?.[1],
    };
  };
  // A page that never picked a language or look: English and light.
  expect(await head()).toEqual({ lang: 'en', scheme: 'light' });

  // The Night look makes the page dark, and the browser is told so.
  await page.goto(`${APP}/sites/${id}/edit`);
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.locator('[data-look="night"]').click();
  await expect(page.getByRole('radio', { name: 'Night' })).toBeChecked();
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await page.goto(`${APP}/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );
  expect(await head()).toEqual({ lang: 'en', scheme: 'dark' });

  // The browser draws the page itself dark too, not only the sections:
  // Levuche's stylesheet would otherwise keep <html> light (#285).
  await page.goto(`${SITES}/${handle}`);
  const root = await page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    return { scheme: html.colorScheme, background: html.backgroundColor };
  });
  expect(root.scheme).toBe('dark');
  expect(root.background).not.toBe('rgb(255, 255, 255)');
});

test('a visitor who signs up lands on the thank-you, not the top of the page', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'A long page');
  // A sign-up at the bottom of a page taller than any screen.
  const [home] = d1<{ pageId: string }>(
    `SELECT p.id AS pageId FROM sites s JOIN pages p ON p.site_id = s.id
     WHERE s.workspace_id = '${id}' AND p.path = '' LIMIT 1`
  );
  const block = `b-${id.slice(-8)}`;
  const tall = JSON.stringify({ title: 'My letter', space: { top: 96 } });
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position) VALUES
       ${Array.from({ length: 12 }, (_, at) => `('${block}-c${at}', '${home.pageId}', 'contact-form', '{}', ${80 + at})`).join(',\n       ')},
       ('${block}-n', '${home.pageId}', 'newsletter-band', '${tall}', 99);`
  );
  await page.goto(`${APP}/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );

  for (const size of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(size);
    await page.goto(`${SITES}/${handle}`);
    const letter = page.locator('[data-block="newsletter-band"]');
    await letter.getByRole('textbox').fill('asha@example.com');
    await letter.getByRole('button').click();
    await expect(page).toHaveURL(/[?]sent=/);
    const thanks = letter.getByRole('status');
    await expect(thanks).toContainText('Thanks!');
    await expect(thanks).toBeInViewport();
  }
});

test('a page published in the app is read back from the sites Worker', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { handle } = await livePage(page, request, 'Worker smoke page');

  const live = await request.get(`${SITES}/${handle}`);
  expect(live.status()).toBe(200);
  const html = await live.text();
  expect(html).toContain('<title>Worker smoke page</title>');

  // And in the browser, as a visitor with no account.
  await page.context().clearCookies();
  await page.goto(`${SITES}/${handle}`);
  await expect(page).toHaveTitle('Worker smoke page');

  // A handle nobody has is not a page.
  const free = await request.get(`${SITES}/${handle}x`);
  expect(free.status()).toBe(404);
});

test('a live page’s section titles are h2 under the profile’s h1 (#287)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Heading levels');

  // A map, whose place is drawn as a title (ui's own level is h3).
  await page.goto(`${APP}/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet.getByLabel('Find a section').fill('map');
  await sheet.locator('[data-section="map-card"]').click();
  await expect(sheet).toBeHidden();
  await page
    .locator('[data-editor-block="map-card"] [data-setting="place"] input')
    .fill('Riverside studio');
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await page.goto(`${APP}/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );

  const html = await (await request.get(`${SITES}/${handle}`)).text();
  const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => +m[1]);
  // One h1 first, then no level skipped on the way down.
  expect(levels[0]).toBe(1);
  expect(levels.filter((level) => level === 1)).toHaveLength(1);
  levels.forEach((level, i) => {
    if (i) expect(level).toBeLessThanOrEqual(levels[i - 1] + 1);
  });
  expect(html).toMatch(/<h2[^>]*>(?:(?!<\/h2>).)*Riverside studio/s);
});

test('a live page’s links carry a ping, and pressing one sends it home (#457)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { handle } = await livePage(page, request, 'Pinged links');

  const live = await request.get(`${SITES}/${handle}`);
  const csp = live.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("connect-src 'self'");
  expect(csp).not.toContain('script-src');
  const html = await live.text();
  // The footer's own links, keyed by their slot, under the page's path.
  expect(html).toContain(`ping="/${handle}/_c/1/footer.made_with"`);
  expect(html).toContain(`ping="/${handle}/_c/1/footer.report"`);

  // A visitor presses "Made with Levuche": the browser posts the ping to
  // the page's own address, and the Worker answers 204.
  await page.context().clearCookies();
  await page.route(/levuche\.com/, (route) =>
    route.fulfill({ status: 200, body: 'website' })
  );
  await page.goto(`${SITES}/${handle}`);
  const pinged = page.waitForRequest(
    (sent) =>
      sent.url().includes(`/${handle}/_c/1/footer.made_with`) &&
      sent.method() === 'POST'
  );
  await page.getByRole('link', { name: 'Made with Levuche' }).click();
  const ping = await pinged;
  expect(ping.resourceType()).toBe('ping');
  expect(ping.postData()).toBe('PING');
  // The page still went where the link said, with no hop through Levuche.
  await expect(page).toHaveURL(
    /^https:\/\/levuche\.com\/\?utm_source=levuche_page/
  );

  // The Worker answers such a ping 204, never kept. (Playwright doesn't
  // report a ping's answer, so it's sent again here as the browser did.)
  const answer = await request.post(ping.url(), {
    data: 'PING',
    headers: {
      'Content-Type': 'text/ping',
      'Ping-From': `${SITES}/${handle}`,
      'Ping-To': 'https://levuche.com/',
    },
  });
  expect(answer.status()).toBe(204);
  expect(answer.headers()['cache-control']).toContain('no-store');

  // A ping that isn't one is answered the same, and nothing else happens.
  const fake = await request.post(`${SITES}/${handle}/_c/1/nothing.0`, {
    data: 'PING',
    headers: { 'Ping-From': 'https://evil.example/' },
  });
  expect(fake.status()).toBe(204);
});

test('links to other sites carry the page’s tags, with its handle and section (#459)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const handle = newHandle();
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Tagged links');
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  // A new page starts with Tag links on, and Settings shows an example.
  await page.goto(`${APP}/sites/${id}/settings?open=tags`);
  const tags = page.locator('[data-tag-links]');
  await expect(
    tags.getByLabel(
      'Tell the sites you link to that people came from your page'
    )
  ).toBeChecked();
  await expect(tags.locator('[data-tag-example]')).toHaveText(
    `https://shop.example/hat?utm_source=levuche&utm_medium=referral&utm_campaign=${handle}&utm_content=link-card`
  );

  await page.goto(`${APP}/sites/${id}/edit`);
  await page.getByRole('button', { name: 'Social icons', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Social icons' }).click();
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  // The links, written straight into the draft: one plain, one already
  // tagged, one paid and an email.
  const links = [
    { label: 'Shop', href: 'https://shop.example/hat?discount=MAYA' },
    { label: 'Tagged', href: 'https://news.example/?utm_source=mine' },
    { label: 'Paid', href: 'https://partner.example/', sponsored: true },
    { label: 'Mail', href: 'mailto:someone@example.com' },
  ];
  d1(
    `UPDATE blocks SET props = '${JSON.stringify({ links })}' WHERE type = 'link-list' AND page_id IN (SELECT p.id FROM pages p JOIN sites s ON s.id = p.site_id WHERE s.workspace_id = '${id}')`
  );
  expect(
    (await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } })).ok()
  ).toBe(true);
  await page.goto(`${APP}/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );

  const html = (
    await (await request.get(`${SITES}/${handle}`)).text()
  ).replaceAll('&amp;', '&');
  expect(html).toContain(
    `href="https://shop.example/hat?discount=MAYA&utm_source=levuche&utm_medium=referral&utm_campaign=${handle}&utm_content=link-list"`
  );
  expect(html).toContain('href="https://news.example/?utm_source=mine"');
  expect(html).toContain('href="https://partner.example/"');
  expect(html).toContain('href="mailto:someone@example.com"');
});
