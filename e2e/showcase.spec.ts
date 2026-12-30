import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import {
  APP,
  COOKIE,
  MOCK,
  newCreator,
  newHandle,
  SITES,
  signInAs,
} from './live-page';
import { seedPages } from './site-pages';

// Showcase pages (#565) against the stand-in Buildbase server and the local
// D1: the Levuche team makes one, shares it, and a visitor with the link
// sees it with its banner and nothing that tracks them, while its address,
// Publish and the private preview link show nothing. The staff user is the
// session "e2e-staff" (STAFF_USER_IDS in e2e/e2e.env). Skipped on a
// deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

const STAFF = 'e2e-staff';

// A second person on the same kind of device as the test's project.
function device() {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } =
    test.info().project.use;
  return { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch };
}

/** The make form folds away once there are showcases: open it. */
async function openMakeForm(page: Page) {
  const make = page.locator('[data-make-showcase]');
  if ((await make.getAttribute('open')) === null)
    await make.locator('> summary').click();
  await expect(
    page.getByLabel('The page’s address (its handle)')
  ).toBeVisible();
}

async function makeSite(page: Page, name: string, handle: string) {
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  return page.url().split('/sites/')[1].split('/')[0];
}

test('a creator who isn’t on the team gets not found', async ({ page }) => {
  await signInAs(page, newCreator());
  const response = await page.goto(`${APP}/staff/showcases`);
  expect(response?.status()).toBe(404);
});

test('a verified address at the team’s domain opens the team’s screens; an unverified one doesn’t', async ({
  page,
}) => {
  await signInAs(page, `e2e-domain-ok-${randomUUID()}`);
  expect((await page.goto(`${APP}/staff/showcases`))?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Showcase pages'
  );
  await signInAs(page, `e2e-domain-no-${randomUUID()}`);
  expect((await page.goto(`${APP}/staff/showcases`))?.status()).toBe(404);
});

test('a showcase opens only at its share link, with its banner and no tracking', async ({
  page,
  browser,
  request,
  isMobile,
}) => {
  // Many screens and share links in one go: 19 to 25 s on CI, and past the
  // 30 s default when the runner is slow.
  test.setTimeout(60_000);
  await signInAs(page, STAFF);
  const handle = newHandle();
  // The staff session makes many pages: each name is its own.
  const id = await makeSite(page, `Maya makes ${handle}`, handle);
  // A form, which a showcase never shows.
  const [{ id: home }] = d1<{ id: string }>(
    `SELECT p.id FROM pages p JOIN sites s ON s.id = p.site_id
     WHERE s.workspace_id = '${id}' AND p.path = ''`
  );
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position) VALUES ('show-form-${handle}', '${home}', 'form-section', '{}', 99)`
  );

  await page.goto(`${APP}/staff`);
  await page.getByRole('link', { name: 'Showcase pages' }).click();
  await expect(page).toHaveURL(/\/staff\/showcases$/);
  await openMakeForm(page);
  await page.getByLabel('The page’s address (its handle)').fill(handle);
  await page
    .getByLabel('The creator’s account')
    .fill('https://www.instagram.com/maya.makes/');
  await confirmWith(
    page,
    page.getByRole('button', { name: 'Make it a showcase' }),
    handle
  );
  await expect(page.getByRole('status').first()).toContainText(
    'That page is a showcase now.'
  );
  const row = page.locator(`[data-showcase="${handle}"]`);
  await expect(row).toContainText('@maya.makes on Instagram');
  await expect(row).toContainText('Left out of the share link: Form');
  await expectNoA11yViolations(page);

  await confirmWith(
    page,
    row.getByRole('button', { name: /^Make a (new )?link$/ }),
    handle
  );
  const field = row.locator('[data-share-link]');
  await expect(field).toHaveValue(
    /\/showcase\/[a-z0-9-]+\/[2-9a-hjkmnp-z]{12}$/
  );
  let url = await field.inputValue();
  // Links don't end (owner, 10 Dec 2026), and the row says so.
  await expect(row.locator('[data-share-ends]')).toHaveAttribute(
    'data-share-ends',
    'never'
  );
  // The link is shown once and never put in the screen's address.
  expect(page.url()).not.toContain('/showcase/');

  // A visitor with the link, signed out.
  const visitor = await (await browser.newContext(device())).newPage();
  const asked: string[] = [];
  visitor.on('request', (one) => asked.push(one.url()));
  const response = await visitor.goto(url);
  expect(response?.status()).toBe(200);
  const headers = (await response?.allHeaders()) ?? {};
  expect(headers['x-robots-tag']).toContain('noindex');
  expect(headers['x-robots-tag']).toContain('noarchive');
  expect(headers['cache-control']).toContain('no-store');
  expect(headers['referrer-policy']).toBe('no-referrer');
  await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/
  );
  // The link carries the page's own name, then its code (owner, 18 Dec
  // 2026). The code alone opens it; a wrong name is sent on to the page's
  // own, and a made-up code under the right name opens nothing.
  expect(new URL(url).pathname).toMatch(new RegExp(`^/showcase/${handle}/`));
  const code = url.split('/').pop() ?? '';
  expect((await request.get(`${APP}/showcase/${code}`)).status()).toBe(200);
  const renamed = await request.get(`${APP}/showcase/not-${handle}/${code}`, {
    maxRedirects: 0,
  });
  expect(renamed.status()).toBe(307);
  expect(renamed.headers().location).toContain(`/showcase/${handle}/${code}`);
  expect(
    (await request.get(`${APP}/showcase/${handle}/k7p2qx9m4tab`)).status()
  ).toBe(404);
  // The badge is small and floats at the bottom right; its details open on
  // hover, or on a tap or the keyboard without a script.
  const badge = visitor.locator('[data-showcase-banner]');
  const details = visitor.locator('[data-showcase-details]');
  await expect(badge.locator('summary')).toContainText('Preview only');
  await expect(details).toBeHidden();
  if (isMobile) {
    // A phone has no hover: a tap opens it.
    await badge.locator('summary').tap();
  } else {
    await badge.locator('summary').hover();
  }
  await expect(details).toBeVisible();
  await expect(details).toContainText(
    'Made by Levuche as a preview for @maya.makes on Instagram.'
  );
  await expect(details).toContainText('Not run by them');
  await expect(
    details.getByRole('button', { name: 'Claim this page' })
  ).toBeVisible();
  if (!isMobile) {
    // The keyboard opens it too, and it stays open without the pointer.
    await visitor.mouse.move(0, 0);
    await badge.locator('summary').focus();
    await visitor.keyboard.press('Enter');
    await visitor.mouse.move(0, 0);
    await expect(details).toBeVisible();
  }
  // The page itself is drawn in a sandboxed frame with an origin of its
  // own, while the badge and its forms stay on the app.
  const frame = visitor.locator('[data-showcase-frame]');
  const sandbox = (await frame.getAttribute('sandbox')) ?? '';
  expect(sandbox).toContain('allow-scripts');
  expect(sandbox).not.toContain('allow-same-origin');
  const shown = visitor.frameLocator('[data-showcase-frame]');
  await expect(shown.locator('[data-block="creator-header"]')).toContainText(
    'Maya makes'
  );
  await expect(shown.locator('[data-block="form-section"]')).toHaveCount(0);
  const inside = visitor.frames().find((one) => /[?&]frame=1/.test(one.url()));
  expect(await inside!.evaluate(() => window.origin)).toBe('null');
  expect(
    await inside!.evaluate(() => {
      try {
        return document.cookie;
      } catch {
        return 'refused';
      }
    })
  ).toBe('refused');
  // Opened on its own, the frame's address is sandboxed too.
  const alone = await request.get(`${url}?frame=1`);
  expect(alone.headers()['content-security-policy']).toMatch(/sandbox /);
  expect(alone.headers()['content-security-policy']).not.toMatch(
    /allow-same-origin/
  );
  expect(alone.headers()['x-frame-options']).toBe('SAMEORIGIN');
  // Its card in a chat is made for the creator (22 Dec 2026): their handle,
  // the name on their page, and a picture of their photo and name, drawn at
  // the link's code and as private as the link.
  await expect(visitor).toHaveTitle(/^A page made for @maya\.makes/);
  await expect(visitor.locator('meta[property="og:title"]')).toHaveAttribute(
    'content',
    'A page made for @maya.makes'
  );
  await expect(
    visitor.locator('meta[property="og:description"]')
  ).toHaveAttribute(
    'content',
    /^A page for Maya makes .+, made by Levuche as a preview\. Only people with this link can see it\.$/
  );
  const picture = visitor.locator('meta[property="og:image"]');
  await expect(picture).toHaveAttribute(
    'content',
    new RegExp(`/showcase/${code}/card\\.png\\?v=[0-9a-f]{16}$`)
  );
  await expect(
    visitor.locator('meta[property="og:image:alt"]')
  ).toHaveAttribute('content', /^The photo and name of Maya makes /);
  await expect(visitor.locator('meta[name="twitter:image"]')).toHaveAttribute(
    'content',
    /\/card\.png\?v=/
  );
  await expect(visitor.locator('meta[property="og:url"]')).toHaveCount(0);
  const card = await request.get(
    new URL((await picture.getAttribute('content')) ?? '', APP).toString()
  );
  expect(card.status()).toBe(200);
  expect(card.headers()['content-type']).toContain('image/png');
  expect(card.headers()['x-robots-tag']).toContain('noindex');
  expect(card.headers()['cache-control']).toContain('no-store');
  const drawn = await card.body();
  expect([...drawn.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(drawn.readUInt32BE(16)).toBe(1200);
  expect(drawn.readUInt32BE(20)).toBe(630);
  // No picture without a working code.
  expect(
    (await request.get(`${APP}/showcase/k7p2qx9m4tab/card.png`)).status()
  ).toBe(404);
  expect(
    (await request.get(`${APP}/showcase/${handle}/card.png`)).status()
  ).toBe(404);
  await expectNoA11yViolations(visitor);
  await visitor.waitForLoadState('networkidle');
  // Nothing from Buildbase (tags, cookie banner, referral, sign-in) loaded.
  expect(asked.filter((one) => one.startsWith(MOCK))).toEqual([]);
  expect(asked.filter((one) => one.includes('/api/auth/'))).toEqual([]);
  await expect(visitor.locator('.saas-os-ui')).toHaveCount(0);

  // Its address on levuche.page shows nothing of it.
  const live = await request.get(`${SITES}/${handle}`);
  expect(await live.text()).not.toContain('Maya makes');

  // It can't be published or get a preview link, and the team is
  // never asked to pay for it: the Publish screen says why instead.
  await page.goto(`${APP}/sites/${id}/publish`);
  await expect(page.locator('[data-showcase-publish]')).toContainText(
    'nothing to publish or pay for'
  );
  await expect(page.getByRole('button', { name: /^(Buy|Pay)/ })).toHaveCount(0);
  await expectNoA11yViolations(page);
  // The editor's Publish sheet says the same, with no Buy your page.
  await page.goto(`${APP}/sites/${id}/edit`);
  // No Preview either: a showcase is seen only at its share links.
  await expect(page.locator('[data-open-preview]')).toHaveCount(0);
  await page.locator('[data-open-publish]').click();
  const sheet = page.locator('#publish-page');
  await expect(sheet.locator('[data-showcase-publish]')).toContainText(
    'nothing to publish or pay for'
  );
  await expect(sheet.getByRole('link', { name: 'Buy your page' })).toHaveCount(
    0
  );
  await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } });
  await page.goto(`${APP}/sites/${id}/publish`);
  await expect(
    page.getByRole('button', { name: 'Publish', exact: true })
  ).toHaveCount(0);
  expect(
    d1<{ v: number | null }>(
      `SELECT live_version AS v FROM sites WHERE workspace_id = '${id}'`
    )[0].v
  ).toBeNull();

  // Turn off links: its link stops, and it stays a showcase with a new one.
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await confirmWith(
    page,
    row.locator('[data-showcase-turn-off]').getByRole('button', {
      name: 'Turn off links',
    }),
    handle
  );
  await expect(page.getByRole('status').first()).toContainText(
    'share links stopped working'
  );
  expect((await visitor.goto(url))?.status()).toBe(404);
  await expect(row.locator('[data-share-none]')).toBeVisible();
  await confirmWith(
    page,
    row.getByRole('button', { name: /^Make a (new )?link$/ }),
    handle
  );
  const next = await row.locator('[data-share-link]').inputValue();
  expect(next).not.toBe(url);
  expect((await visitor.goto(next))?.status()).toBe(200);
  // A new link turns the one before it off.
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await confirmWith(
    page,
    row.getByRole('button', { name: /^Make a (new )?link$/ }),
    handle
  );
  await expect(row.locator('[data-share-current="new"]')).toBeVisible();
  url = await row.locator('[data-share-link]').inputValue();
  expect((await visitor.goto(next))?.status()).toBe(404);

  // Made ordinary again, every share link stops at once.
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  // It asks first: keeping it a showcase changes nothing.
  const ordinary = page
    .locator(`[data-showcase="${handle}"]`)
    .getByRole('button', { name: 'Make ordinary' });
  const sure = page.getByRole('dialog', {
    name: 'Make this an ordinary page?',
  });
  await openRowMore(ordinary);
  await ordinary.click();
  await expect(sure).toContainText('Every share link to it stops working');
  // No button to do it until the page's address is typed exactly.
  const go = sure.locator('[data-confirm-button]');
  await expect(go).toHaveCount(0);
  await sure.locator('[data-confirm-input]').fill(`${handle}x`);
  await expect(go).toHaveCount(0);
  await expectNoA11yViolations(page);
  await sure.getByRole('button', { name: 'Cancel' }).click();
  await expect(sure).toBeHidden();
  expect((await visitor.goto(url))?.status()).toBe(200);
  await confirmWith(page, ordinary, handle);
  await expect(page.getByRole('status').first()).toContainText(
    'ordinary page again'
  );
  expect((await visitor.goto(url))?.status()).toBe(404);
});

async function shareShowcase(page: Page) {
  await signInAs(page, STAFF);
  const handle = newHandle();
  // Each its own account: one removed can't be a showcase again.
  const account = `for_${handle.slice(2)}`;
  const id = await makeSite(page, `Showcase ${handle}`, handle);
  await page.goto(`${APP}/staff/showcases`);
  await openMakeForm(page);
  await page.getByLabel('The page’s address (its handle)').fill(handle);
  await page
    .getByLabel('The creator’s account')
    .fill(`https://www.instagram.com/${account}/`);
  await confirmWith(
    page,
    page.getByRole('button', { name: 'Make it a showcase' }),
    handle
  );
  const row = page.locator(`[data-showcase="${handle}"]`);
  await confirmWith(
    page,
    row.getByRole('button', { name: /^Make a (new )?link$/ }),
    handle
  );
  const field = row.locator('[data-share-link]');
  await expect(field).toHaveValue(
    /\/showcase\/[a-z0-9-]+\/[2-9a-hjkmnp-z]{12}$/
  );
  return { handle, id, url: await field.inputValue() };
}

test('a showcase with several pages is claimed with all of them, for $29 (#6)', async ({
  page,
  browser,
  request,
}) => {
  const { handle, id, url } = await shareShowcase(page);
  seedPages(id, ['Shop', 'About']);
  // The sections of a new page that are still to fill in would stop Publish.
  d1(
    `DELETE FROM blocks WHERE type IN ('social-icons', 'link-list')
     AND page_id IN (SELECT p.id FROM pages p JOIN sites s ON s.id = p.site_id
       WHERE s.workspace_id = '${id}')`
  );
  const creator = await (await browser.newContext(device())).newPage();
  await signInAs(creator, newCreator());
  await creator.goto(url);
  await creator.locator('[data-showcase-banner] summary').click();
  await creator.getByRole('button', { name: 'Claim this page' }).click();
  await creator.getByRole('button', { name: 'Pay and claim' }).click();
  // One checkout for the page and the rest, never $9 and then $20.
  await expect(
    creator.getByRole('heading', { name: 'Pay $29.00' })
  ).toBeVisible();
  await creator.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(creator).toHaveURL(/\/sites\/[^/]+\/publish\?done=claimed$/);
  const theirs = creator.url().split('/sites/')[1].split('/')[0];
  await creator.goto(`${APP}/sites/${theirs}/edit`);
  await expect(
    creator.locator('[data-page-strip]').getByRole('link')
  ).toHaveText([/^Home/, /^Shop/, /^About/]);

  // Nothing more to pay before its pages go live.
  await creator.goto(`${APP}/sites/${theirs}/publish`);
  await expect(creator.locator('[data-buy]')).toHaveCount(0);
  await creator.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(creator.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );
  for (const path of ['', '/shop', '/about'])
    expect((await request.get(`${SITES}/${handle}${path}`)).status()).toBe(200);
});

test('a creator claims a showcase by paying, and it moves into their account', async ({
  page,
  browser,
}) => {
  const { handle, id, url } = await shareShowcase(page);
  const creator = await (await browser.newContext(device())).newPage();
  await signInAs(creator, newCreator());
  await creator.goto(url);
  await creator.locator('[data-showcase-banner] summary').click();
  await creator.getByRole('button', { name: 'Claim this page' }).click();
  await expect(creator).toHaveURL(/\/claim$/);
  // The token travels in a cookie, never in an address.
  expect(creator.url()).not.toMatch(/\/showcase\//);
  await expect(creator.locator(`[data-claim="${handle}"]`)).toBeVisible();
  // The fee is named: the amount from Buildbase's public list when it has
  // one (the stand-in's has none), else "the one-time page fee".
  await expect(creator.locator('[data-claim-fee]')).toContainText(
    /pay .+ at the checkout\. There’s no monthly fee\./
  );
  await expectNoA11yViolations(creator);
  await creator.getByRole('button', { name: 'Pay and claim' }).click();
  await expect(creator).toHaveURL(/localhost:3101\/checkout/);

  // While they're at the checkout, someone else with the link can't pay.
  const other = await (await browser.newContext(device())).newPage();
  await signInAs(other, newCreator());
  await other.goto(url);
  await other.locator('[data-showcase-banner] summary').click();
  await other.getByRole('button', { name: 'Claim this page' }).click();
  await expect(other.locator('[data-claim-held]')).toBeVisible();
  await expect(
    other.getByRole('button', { name: 'Pay and claim' })
  ).toHaveCount(0);

  await creator.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(creator).toHaveURL(/\/sites\/[^/]+\/publish\?done=claimed$/);
  await expect(creator.getByRole('status').first()).toContainText(
    'This page is yours now.'
  );
  const theirs = creator.url().split('/sites/')[1].split('/')[0];
  expect(theirs).not.toBe(id);
  const [row] = d1<{ ws: string; sf: string | null }>(
    `SELECT workspace_id AS ws, showcase_for AS sf FROM sites s JOIN handles h ON h.site_id = s.id AND h.kind = 'site' WHERE h.handle = '${handle}'`
  );
  expect(row).toEqual({ ws: theirs, sf: null });
  // The share link ended with the claim.
  expect((await creator.goto(url))?.status()).toBe(404);

  // The team sees the claim and can delete its old, empty workspace.
  await page.goto(`${APP}/staff/showcases`);
  await page.getByLabel('Search by address, account or person').fill(handle);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.locator('[data-filter="claimed"]').click();
  await expect(page).toHaveURL(/state=claimed/);
  const claimed = page.locator(
    `[data-showcase="${handle}"][data-state="claimed"]`
  );
  await expect(claimed).toBeVisible();
  await expect(claimed).toContainText('Claimed');
  await expectNoA11yViolations(page);
  await confirmWith(
    page,
    claimed.getByRole('button', { name: 'Delete old workspace' }),
    handle
  );
  await expect(page.getByRole('status').first()).toContainText(
    'The old empty workspace is deleted.'
  );
});

test('a guest gives an email before they pay and claim (#1276)', async ({
  page,
  browser,
}) => {
  const { handle, url } = await shareShowcase(page);
  const guest = await (await browser.newContext(device())).newPage();
  await signInAs(guest, `e2e-guest-${randomUUID()}`);
  await guest.goto(url);
  await guest.locator('[data-showcase-banner] summary').click();
  await guest.getByRole('button', { name: 'Claim this page' }).click();
  await expect(guest).toHaveURL(/\/claim$/);
  await expect(guest.locator(`[data-claim="${handle}"]`)).toBeVisible();
  const first = guest.locator('[data-claim-email-first]');
  await expect(first).toContainText(
    'Add your email first, then pay and claim this page.'
  );
  const pay = guest.getByRole('button', { name: 'Pay and claim' });
  await expect(pay).toHaveCount(0);
  await expectNoA11yViolations(guest);

  // The code makes them an account, and the same screen lets them pay.
  await first.getByLabel('Email').fill('claims-it@example.com');
  await first.getByRole('button', { name: 'Send code' }).click();
  await first.getByLabel('6-digit code').fill('123456');
  await first.getByRole('button', { name: 'Continue' }).click();
  await expect(pay).toBeVisible();
  await expect(first).toHaveCount(0);
  await pay.click();
  await expect(guest).toHaveURL(/localhost:3101\/checkout/);
});

test('someone with no account who presses Claim comes back to that page after signing up', async ({
  page,
  browser,
}) => {
  const { handle, url } = await shareShowcase(page);
  const visitorContext = await browser.newContext(device());
  const visitor = await visitorContext.newPage();
  await visitor.goto(url);
  await visitor.locator('[data-showcase-banner] summary').click();
  await visitor.getByRole('button', { name: 'Claim this page' }).click();
  // Signed out: the sign-in screen names the page being claimed.
  await expect(visitor).toHaveURL(/\/claim$/);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(
    'Sign in to claim your page'
  );
  await expect(visitor.locator(`[data-claiming="${handle}"]`)).toBeVisible();
  await expectNoA11yViolations(visitor);
  // levuche.com's sign-in screen at the app's home says the same.
  await visitor.goto(`${APP}/`);
  await expect(visitor.locator(`[data-claiming="${handle}"]`)).toBeVisible();

  // Signing up brings them back to the home screen, not /claim (Buildbase
  // keeps its return address for ten minutes only). With no pages yet they
  // still go to the claim first, not to make a new page.
  // (Off the sign-in screen first: it loads again by itself once a
  // session appears.)
  await visitor.goto('about:blank');
  await visitorContext.addCookies([
    { name: COOKIE, value: newCreator(), url: APP },
  ]);
  await visitor.goto(`${APP}/`);
  await expect(visitor).toHaveURL(/\/claim$/);
  await expect(visitor.locator(`[data-claim="${handle}"]`)).toBeVisible();
  await expect(
    visitor.getByRole('button', { name: 'Pay and claim' })
  ).toBeVisible();

  // Not now lets it go: home goes on to make a first page.
  await visitor.getByRole('button', { name: 'Not now' }).click();
  await expect(visitor).toHaveURL(/\/new$/);
  await expect(visitor.getByLabel('Page name')).toBeVisible();
  await visitor.goto(`${APP}/`);
  await expect(visitor).toHaveURL(/\/new$/);
  // Claim this page on the link again starts over.
  await visitor.goto(url);
  await visitor.locator('[data-showcase-banner] summary').click();
  await visitor.getByRole('button', { name: 'Claim this page' }).click();
  await expect(visitor.locator(`[data-claim="${handle}"]`)).toBeVisible();
});

test('anyone with the link can remove the page, and bring it back on the same link', async ({
  page,
  browser,
}) => {
  const { handle, url } = await shareShowcase(page);
  const visitor = await (await browser.newContext(device())).newPage();
  await visitor.goto(url);
  await removeFrom(visitor);
  // Not signed in as the team: no Undo, but the link says whose page it was.
  await expect(visitor).toHaveURL(url);
  await expect(visitor.locator('[data-showcase-undo]')).toHaveCount(0);
  const removedScreen = visitor.locator(`[data-removed-showcase="${handle}"]`);
  await expect(removedScreen).toContainText(
    `@for_${handle.slice(2)} on Instagram`
  );
  await expect(visitor.locator('[data-showcase-frame]')).toHaveCount(0);
  await expect(visitor).toHaveTitle(/^Page preview/);
  await expectNoA11yViolations(visitor);
  // Its picture and an unknown link give nothing away.
  const code = url.split('/').at(-1)!;
  const other = code.replace(/.$/, (last) => (last === '2' ? '3' : '2'));
  expect((await visitor.request.get(url.replace(code, other))).status()).toBe(
    404
  );
  // The team's table shows it removed, and it can't be shared again.
  await page.goto(`${APP}/staff/showcases?state=removed&q=${handle}`);
  const removed = page.locator(`[data-showcase="${handle}"]`);
  await expect(removed).toHaveAttribute('data-state', 'removed');
  await expect(
    removed.getByRole('button', { name: /^Make a (new )?link$/ })
  ).toHaveCount(0);

  // The team can't use the link to go round a removal it didn't make.
  await page.goto(url);
  await expect(
    page.locator('[data-bring-back-refused="not-team"]')
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bring it back' })).toHaveCount(
    0
  );

  // Changed their mind: the same link opens the page again.
  await visitor.goto(url);
  await visitor.getByRole('button', { name: 'Bring it back' }).click();
  await expect(visitor).toHaveURL(url);
  await expect(visitor.locator('[data-showcase-banner]')).toBeAttached();
  await expect(visitor.locator('[data-showcase-frame]')).toBeAttached();
  await page.goto(`${APP}/staff/showcases`);
  const log = page.locator('[data-takedown-log]');
  await log.locator('> summary').click();
  await expect(
    log.locator('[data-log-action="restore"]').filter({ hasText: handle })
  ).toContainText('Brought back from its link');
});

/**
 * Remove from a share link's panel: it asks first, and nothing is
 * recorded until "Yes, remove it" (owner, 9 Dec 2026).
 */
async function removeFrom(page: Page) {
  const url = page.url();
  await page.locator('[data-showcase-banner] summary').click();
  await page.getByRole('link', { name: 'Remove this page' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Remove this page?'
  );
  await expect(
    page.getByText('this same link can bring it back')
  ).toBeVisible();
  // Keep it: nothing happened, the link still works.
  await page.getByRole('link', { name: 'Keep it' }).click();
  await expect(page).toHaveURL(url);
  await expect(page.locator('[data-showcase-banner]')).toBeAttached();
  await page.locator('[data-showcase-banner] summary').click();
  await page.getByRole('link', { name: 'Remove this page' }).click();
  await page.getByRole('button', { name: 'Yes, remove it' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /^This page (is gone|was removed)$/
  );
}

/** The team's table, on the row of one removed showcase. */
async function removedRow(page: Page, handle: string) {
  await page.goto(`${APP}/staff/showcases?state=removed&q=${handle}`);
  const row = page.locator(`[data-showcase="${handle}"]`);
  await expect(row).toHaveAttribute('data-state', 'removed');
  return row;
}

/** Fills a restore or override sheet: the address, then a reason. */
async function restoreWith(
  page: Page,
  open: Locator,
  handle: string,
  reason: string
) {
  await open.click();
  const sheet = page.locator('dialog[open]');
  await sheet.locator('[data-confirm-input]').fill(handle);
  await expect(sheet.locator('[data-confirm-button]')).toHaveCount(0);
  await sheet.locator('[data-confirm-reason]').fill(reason);
  await sheet.locator('[data-confirm-button]').click();
}

test('a team member who removes their own link by mistake can undo it for 10 minutes', async ({
  page,
}) => {
  const { url } = await shareShowcase(page);
  // Still signed in as the team member, checking their own link.
  await page.goto(url);
  await removeFrom(page);
  const undo = page.locator('[data-showcase-undo]');
  await expect(undo).toContainText('undo this for 10 minutes');
  await expectNoA11yViolations(page);
  expect(await (await page.request.get(url)).text()).toContain(
    'This page was removed'
  );
  await undo.getByRole('button', { name: 'Undo' }).click();
  // Back as a showcase, on a new link that works.
  await expect(page).toHaveURL(/\/showcase\/[a-z0-9-]+\/[2-9a-hjkmnp-z]{12}$/);
  expect(page.url()).not.toBe(url);
  await expect(page.locator('[data-showcase-banner]')).toBeAttached();
  // Undo is used up.
  await page.goto(`${APP}/showcase/removed`);
  await expect(page.locator('[data-showcase-undo]')).toHaveCount(0);
});

test('a team member’s removal is restored later from the team’s screen, and logged', async ({
  page,
}) => {
  const { handle, url } = await shareShowcase(page);
  await page.goto(url);
  await removeFrom(page);
  // Another team member (not an admin) restores it.
  await signInAs(page, `e2e-domain-ok-${randomUUID()}`);
  const row = await removedRow(page, handle);
  await expect(row.locator('[data-removed-by]')).toHaveText('By a team member');
  await restoreWith(
    page,
    row.getByRole('button', { name: 'Restore' }),
    handle,
    'Pressed Remove while checking the link'
  );
  const field = row.locator('[data-share-link]');
  await expect(field).toHaveValue(
    /\/showcase\/[a-z0-9-]+\/[2-9a-hjkmnp-z]{12}$/
  );
  const link = await field.inputValue();
  expect((await page.request.get(link)).status()).toBe(200);
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await expect(page.locator(`[data-showcase="${handle}"]`)).not.toHaveAttribute(
    'data-state',
    'removed'
  );
  const log = page.locator('[data-takedown-log]');
  await log.locator('> summary').click();
  await expect(
    log.locator('[data-log-action="restore"]').filter({ hasText: handle })
  ).toContainText('Pressed Remove while checking the link');
  await expectNoA11yViolations(page);
});

test('a removal by someone not signed in can’t be restored: only an admin overrides it', async ({
  page,
  browser,
}) => {
  const { handle, url } = await shareShowcase(page);
  const visitor = await (await browser.newContext(device())).newPage();
  await visitor.goto(url);
  await removeFrom(visitor);

  // A team member who isn't an admin: no Restore, no Override.
  await signInAs(page, `e2e-domain-ok-${randomUUID()}`);
  let row = await removedRow(page, handle);
  await expect(row.locator('[data-removed-by]')).toHaveText('Not by the team');
  await expect(row.getByRole('button', { name: 'Restore' })).toHaveCount(0);
  await expect(
    row.getByRole('button', { name: 'Override removal' })
  ).toHaveCount(0);
  await expect(row).toContainText('It can’t be restored.');

  // An admin overrides it with a written reason.
  await signInAs(page, STAFF);
  row = await removedRow(page, handle);
  await restoreWith(
    page,
    row.getByRole('button', { name: 'Override removal' }),
    handle,
    'The creator wrote to us asking to see the page again'
  );
  const field = row.locator('[data-share-link]');
  await expect(field).toHaveValue(
    /\/showcase\/[a-z0-9-]+\/[2-9a-hjkmnp-z]{12}$/
  );
  expect((await page.request.get(await field.inputValue())).status()).toBe(200);
  await page.goto(`${APP}/staff/showcases`);
  const log = page.locator('[data-takedown-log]');
  await log.locator('> summary').click();
  await expect(
    log.locator('[data-log-action="override"]').filter({ hasText: handle })
  ).toContainText('The creator wrote to us');
});

test('an unknown or ended share link is not found', async ({ page }) => {
  const response = await page.goto(`${APP}/showcase/${'a'.repeat(64)}`);
  expect(response?.status()).toBe(404);
});

test('a showcase keeps the team’s arrangement on each screen', async ({
  page,
  browser,
}) => {
  test.skip(test.info().project.name !== 'desktop', 'arranged on a computer');
  const { id, url } = await shareShowcase(page);
  await page.goto(`${APP}/sites/${id}/edit`);
  await page.getByRole('button', { name: 'Arrange', exact: true }).click();
  await page
    .getByRole('group', { name: 'Arrange for' })
    .getByRole('button', { name: 'Computer' })
    .click();
  // The profile, narrower by a column. (A new page's empty links aren't drawn.)
  const profile = page.locator(
    '[data-arrange-section][data-arrange-place^="Profile:"]'
  );
  const wide = Number(
    /(\d+) columns wide/.exec(
      (await profile.getAttribute('data-arrange-place'))!
    )![1]
  );
  await profile.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(profile).toHaveAttribute(
    'data-arrange-place',
    new RegExp(`${wide - 1} columns wide`)
  );
  await expect(page.locator('[data-save]')).toHaveText('Saved');

  // The share link draws the page as arranged, not the starting layout.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  await expect(
    visitor
      .frameLocator('[data-showcase-frame]')
      .locator(`[style*="--grid-d-col:1 / span ${wide - 1};"]`)
  ).toHaveCount(1);
});

test('a permanent showcase keeps its link, offers no claim, and anyone can make a page like it', async ({
  page,
  browser,
  isMobile,
}) => {
  // Long: it makes the page, the showcase and three people's copies, and
  // reads the database with wrangler four times, which is near 30s on CI.
  test.setTimeout(60_000);
  await signInAs(page, STAFF);
  const handle = newHandle();
  const id = await makeSite(page, `Example ${handle}`, handle);
  await page.goto(`${APP}/staff/showcases`);
  await openMakeForm(page);
  await page.getByLabel('The page’s address (its handle)').fill(handle);
  await page.getByLabel('The creator’s account').fill('@example.co');
  await confirmWith(
    page,
    page.getByRole('button', { name: 'Make it a showcase' }),
    handle
  );
  await expect(page).toHaveURL(/done=made/);
  const row = page.locator(`[data-showcase="${handle}"]`);
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await confirmWith(
    page,
    row.getByRole('button', { name: 'Make permanent' }),
    handle
  );
  await expect(page.getByRole('status').first()).toContainText(
    'That showcase is permanent now'
  );
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await expect(row).toHaveAttribute('data-state', 'permanent');
  await expectNoA11yViolations(page);
  await confirmWith(
    page,
    row.getByRole('button', { name: /^Make a (new )?link$/ }),
    handle
  );
  await expect(row).toContainText('The showcase is permanent, so use it on');
  const url = await row.locator('[data-share-link]').inputValue();
  const [{ endsAt }] = d1<{ endsAt: string }>(
    `SELECT max(l.ends_at) AS endsAt FROM showcase_links l
     JOIN sites s ON s.id = l.site_id WHERE s.workspace_id = '${id}'`
  );
  expect(endsAt.startsWith('9999-')).toBe(true);

  // A visitor sees an example: no Claim, no Remove, and a way to copy it.
  // An ad's visitor arrives with its tags and Meta's click id.
  const visitor = await (await browser.newContext(device())).newPage();
  const asked: string[] = [];
  visitor.on('request', (one) => asked.push(one.url()));
  expect(
    (
      await visitor.goto(`${url}?utm_campaign=xmas26&fbclid=IwAR0abc_1-2`)
    )?.status()
  ).toBe(200);
  // The way to make one's own is in view at once, beside the badge, and
  // keeps the ad's tags and click id (owner, 20 Dec 2026).
  const make = visitor.locator('[data-showcase-make]');
  await expect(make).toBeVisible();
  await expect(make).toHaveText('Make a page like this');
  const makeHref = new URL((await make.getAttribute('href')) ?? '', APP)
    .searchParams;
  expect(makeHref.get('quick')).toBe('1');
  expect(makeHref.get('utm_campaign')).toBe('xmas26');
  expect(makeHref.get('fbclid')).toBe('IwAR0abc_1-2');
  // An example loads the app's tags (and their cookie banner), so an ad's
  // visitor is counted; still no sign-in or referral.
  await visitor.waitForLoadState('networkidle');
  expect(
    asked.some((one) => one.startsWith(MOCK) && one.includes('/tracking'))
  ).toBe(true);
  expect(asked.filter((one) => one.includes('/api/auth/'))).toEqual([]);
  const badge = visitor.locator('[data-showcase-banner]');
  await expect(badge.locator('summary')).toContainText('Example page');
  if (isMobile) await badge.locator('summary').tap();
  else await badge.locator('summary').hover();
  const details = visitor.locator('[data-showcase-details]');
  await expect(details).toContainText(
    'Made by Levuche as an example for @example.co on Instagram.'
  );
  await expect(details.getByRole('button')).toHaveCount(0);
  await expect(
    details.getByRole('link', { name: 'Make a page like this' })
  ).toBeVisible();
  // It makes the copy at once (#1110).
  await expect(
    details.getByRole('link', { name: 'Make a page like this' })
  ).toHaveAttribute('href', /\/new\?showcase=[^&]+&quick=1/);
  await expectNoA11yViolations(visitor);
  // An example's card in a chat is still Levuche's own, and it has no
  // drawn picture of its own.
  await expect(visitor.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    /\/share\/levuche\.png$/
  );
  await expect(
    visitor.locator('meta[property="og:description"]')
  ).toHaveAttribute('content', 'A creator page made with Levuche.');
  const exampleCode = new URL(url).pathname.split('/').pop() ?? '';
  expect(
    (
      await visitor.request.get(`${APP}/showcase/${exampleCode}/card.png`)
    ).status()
  ).toBe(404);
  const levucheCard = await visitor.request.get(`${APP}/share/levuche.png`);
  expect(levucheCard.status()).toBe(200);
  expect(levucheCard.headers()['content-type']).toContain('image/png');
  await visitor.screenshot({
    path: test.info().outputPath('permanent-showcase.png'),
  });
  // Its own address shows it too, as an example that offers a copy.
  const own = await visitor.goto(`${SITES}/${handle}`);
  expect(own?.status()).toBe(200);
  expect((await own?.allHeaders())?.['x-robots-tag']).toContain('noindex');
  await expect(visitor.locator('[data-example-badge]')).toHaveAttribute(
    'href',
    new RegExp(`/new\\?showcase=${handle}`)
  );
  await visitor.goto(url);
  // A claim sent by hand goes back to the page.
  const token = url.split('/').pop() ?? '';
  const claim = await visitor.request.post(`${APP}/api/showcase/claim`, {
    form: { token },
    headers: { Origin: APP },
    maxRedirects: 0,
  });
  expect(claim.headers().location).toContain(`/showcase/${handle}/${token}`);

  // The example's own "Make yours" band, which no copy carries (#1107).
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position)
     SELECT 'make-yours-${handle}', p.id, 'featured-link',
       '{"title":"Make yours for $9","href":"https://app.levuche.com/new?showcase=${handle}&quick=1"}', 98
     FROM pages p JOIN sites s ON s.id = p.site_id
     WHERE s.workspace_id = '${id}' AND p.path = ''`
  );

  // A creator makes their own page as a copy of it.
  const creator = await (await browser.newContext(device())).newPage();
  await signInAs(creator, newCreator());
  await creator.goto(`${APP}/new?showcase=${token}`);
  await expect(creator.getByTestId('showcase-choice')).toContainText(
    `Starting from Example ${handle}`
  );
  await expect(creator.locator('[data-starting-layouts]')).toHaveCount(0);
  await expectNoA11yViolations(creator);
  await creator.screenshot({
    path: test.info().outputPath('new-from-showcase.png'),
    fullPage: true,
  });
  const mine = newHandle();
  await creator.getByLabel('Page name').fill('My copy');
  await creator.getByLabel('Address').fill(mine);
  await creator.getByRole('button', { name: 'Make the page' }).click();
  await expect(creator).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const types = (ws: string) =>
    d1<{ type: string }>(
      `SELECT b.type FROM blocks b JOIN pages p ON p.id = b.page_id
       JOIN sites s ON s.id = p.site_id
       WHERE s.workspace_id = '${ws}' AND p.path = '' ORDER BY b.position`
    ).map((one) => one.type);
  const copyWs = creator.url().split('/sites/')[1].split('/')[0];
  const copied = types(id).filter((type) => type !== 'featured-link');
  expect(types(id)).toHaveLength(copied.length + 1);
  expect(types(copyWs)).toEqual(copied);

  // A guest's quick copy (#1110): made at once with a generated address,
  // opened in the editor, and opened again on a second visit.
  const guest = await (await browser.newContext(device())).newPage();
  await signInAs(guest, `e2e-guest-${randomUUID()}`);
  await guest.goto(`${APP}/new?showcase=${token}&quick=1`);
  await expect(guest).toHaveURL(/\/sites\/[^/]+\/edit\?made=1$/);
  const quickWs = guest.url().split('/sites/')[1].split('/')[0];
  expect(types(quickWs)).toEqual(copied);
  const [{ quickHandle }] = d1<{ quickHandle: string }>(
    `SELECT h.handle AS quickHandle FROM sites s
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE s.workspace_id = '${quickWs}'`
  );
  expect(quickHandle).toMatch(new RegExp(`^${handle}-[a-z2-9]{4}$`));
  await guest.goto(`${APP}/new?showcase=${token}&quick=1`);
  await expect(guest).toHaveURL(new RegExp(`/sites/${quickWs}/edit$`));
  expect(
    d1<{ n: number }>(
      `SELECT count(*) AS n FROM handles
       WHERE kind = 'site' AND handle LIKE '${handle}-%'`
    )[0].n
  ).toBe(1);

  // Off again: it can be claimed.
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await confirmWith(
    page,
    row.getByRole('button', { name: 'Stop being permanent' }),
    handle
  );
  await expect(
    page.getByText('That showcase isn’t permanent any more')
  ).toBeVisible();
  await expect(row).not.toHaveAttribute('data-state', 'permanent');
  // Its public link stops at once; a new one shows it as a preview again.
  expect((await visitor.goto(url))?.status()).toBe(404);
  await confirmWith(
    page,
    row.getByRole('button', { name: /^Make a (new )?link$/ }),
    handle
  );
  const privately = await row.locator('[data-share-link]').inputValue();
  await visitor.goto(privately);
  await expect(visitor.locator('[data-showcase-banner] summary')).toContainText(
    'Preview only'
  );
  // And its address shows nothing again.
  expect((await visitor.goto(`${SITES}/${handle}`))?.status()).toBe(404);
});

// An ad's visitor (22 Dec 2026): on their first visit the cookie banner is
// up, and the way to make a page has to be above it; then one press starts
// them as a guest, on a copy of the example they chose.
test('a first-time visitor to an example starts a copy of it as a guest', async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  await signInAs(page, STAFF);
  const handle = newHandle();
  await makeSite(page, `Example ${handle}`, handle);
  await page.goto(`${APP}/staff/showcases`);
  await openMakeForm(page);
  await page.getByLabel('The page’s address (its handle)').fill(handle);
  await page.getByLabel('The creator’s account').fill('@example.co');
  await confirmWith(
    page,
    page.getByRole('button', { name: 'Make it a showcase' }),
    handle
  );
  await expect(page).toHaveURL(/done=made/);
  const row = page.locator(`[data-showcase="${handle}"]`);
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await confirmWith(
    page,
    row.getByRole('button', { name: 'Make permanent' }),
    handle
  );
  // Wait for the change to finish before leaving, or the visit below can
  // cut it off (as the permanent-showcase test above does).
  await expect(page.getByRole('status').first()).toContainText(
    'That showcase is permanent now'
  );
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await expect(row).toHaveAttribute('data-state', 'permanent');
  await confirmWith(
    page,
    row.getByRole('button', { name: /^Make a (new )?link$/ }),
    handle
  );
  const url = await row.locator('[data-share-link]').inputValue();

  // A tag that needs a yes brings the cookie banner up. No tag loads here.
  const context = await browser.newContext(device());
  await context.route(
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
  const visitor = await context.newPage();
  await visitor.goto(`${url}?utm_campaign=xmas26&fbclid=IwAR0abc_1-2`);
  const banner = visitor.getByRole('region', { name: 'Cookie consent' });
  await expect(banner).toBeVisible();
  const make = visitor.locator('[data-showcase-make]');
  await expect(make).toBeVisible();
  const [above, below] = [await make.boundingBox(), await banner.boundingBox()];
  expect(above!.y + above!.height).toBeLessThanOrEqual(below!.y);
  await visitor.screenshot({
    path: test.info().outputPath('example-with-cookie-banner.png'),
  });

  // The sign-in screen speaks to them, and starts them in one press.
  await make.click();
  await expect(visitor).toHaveURL(/\/new\?showcase=[^&]+&quick=1/);
  await expect(
    visitor.getByRole('heading', { name: 'Make your own page like this' })
  ).toBeVisible();
  await expect(visitor.locator('[data-legal-note="account"]')).toBeVisible();
  await expect(visitor.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  await expectNoA11yViolations(visitor, 'main');
  await visitor.screenshot({
    path: test.info().outputPath('copy-sign-in.png'),
  });
  await visitor.getByRole('button', { name: 'Start my page' }).click();

  // Back as a guest, on a copy of the example, not an empty form.
  await expect(visitor).toHaveURL(/\/sites\/[^/]+\/edit\?made=1$/);
  await expect(visitor.locator('[data-guest-banner]')).toBeVisible();
  const mine = visitor.url().split('/sites/')[1].split('/')[0];
  expect(
    d1<{ name: string }>(
      `SELECT h.handle AS name FROM sites s
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE s.workspace_id = '${mine}'`
    )[0].name
  ).toMatch(new RegExp(`^${handle}-[a-z2-9]{4}$`));
});

test('a page made on levuche.com’s home page is still there after signing in, and becomes their page', async ({
  page,
}) => {
  const ending = newHandle().slice(-6);
  // As the home page sends it (Levuche/website, src/lib/home/hand-off.ts).
  const made = Buffer.from(
    JSON.stringify({
      v: 1,
      name: `Ana’s Class ${ending}`,
      named: true,
      address: `anas-class-${ending}`,
      theme: { colors: { bg: '#DCE7FF', accent: '#C93A20' } },
      blocks: [
        {
          type: 'timeline',
          props: { items: [{ date: 'Mon', title: 'Cut the pizza' }] },
        },
        {
          type: 'creator-header',
          props: {
            name: `Ana’s Class ${ending}`,
            tagline: 'Maths for small classes.',
          },
        },
        {
          type: 'featured-link',
          props: {
            href: '#your-link',
            title: 'My worksheets',
            detail: '20 to print.',
            price: { value: '$35' },
          },
        },
        {
          type: 'text-block',
          props: { overlay: 'your-link', text: 'Put in your link.' },
        },
      ],
      places: [
        { x: 0, y: 0, w: 4, h: 5 },
        { x: 4, y: 0, w: 6, h: 5 },
        { x: 0, y: 5, w: 10, h: 8 },
      ],
    })
  ).toString('base64url');
  const asked: string[] = [];
  page.on('request', (one) => asked.push(one.url()));
  await page.goto(`${APP}/new?quick=1&made=1#made=${made}`);
  await expect(
    page.getByRole('heading', { name: 'Keep the page you made' })
  ).toBeVisible();
  // What they made is out of the address before anything can read it there.
  await expect(page).toHaveURL(/\/new\?quick=1&made=1$/);
  await expectNoA11yViolations(page, 'main');
  await page.screenshot({ path: test.info().outputPath('keep-sign-in.png') });
  await page.getByRole('button', { name: 'Start my page' }).click();

  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?made=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  const blocks = d1<{ type: string; props: string }>(
    `SELECT b.type, b.props FROM blocks b JOIN pages p ON p.id = b.page_id
     JOIN sites s ON s.id = p.site_id
     WHERE s.workspace_id = '${id}' AND p.path = '' ORDER BY b.position`
  );
  expect(blocks.map((one) => one.type)).toEqual([
    'timeline',
    'creator-header',
    'featured-link',
    'text-block',
  ]);
  expect(JSON.parse(blocks[1].props)).toMatchObject({
    name: `Ana’s Class ${ending}`,
    tagline: 'Maths for small classes.',
  });
  expect(JSON.parse(blocks[2].props)).toMatchObject({
    title: 'My worksheets',
    price: { value: '$35' },
  });
  const [site] = d1<{ handle: string; theme: string }>(
    `SELECT h.handle, s.theme FROM sites s
     JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
     WHERE s.workspace_id = '${id}'`
  );
  // The address the home page showed, as nobody has it.
  expect(site.handle).toBe(`anas-class-${ending}`);
  expect(JSON.parse(site.theme).colors.bg.toLowerCase()).toBe('#dce7ff');
  // They see it, with their words: on a phone too, where the editor shows
  // the page or its sections, not both.
  await expect(page.getByText('My worksheets').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('kept-page.png') });
  // It never went to a server in an address.
  expect(asked.filter((one) => one.includes(made.slice(0, 40)))).toEqual([]);

  // Pressing it again on the home page doesn't make a second one.
  await page.goto(`${APP}/new?quick=1&made=1#made=${made}`);
  await expect(page).not.toHaveURL(/\/new/);
  expect(
    d1<{ n: number }>(
      `SELECT count(*) AS n FROM handles
       WHERE kind = 'site' AND handle LIKE 'anas-class-${ending}%'`
    )[0].n
  ).toBe(1);
});

// People come from an ad and a home page in their own language, and the app
// goes on in it (src/lib/app-words). A new language only needs its row here.
for (const one of [
  {
    lang: 'hi',
    title: 'आपका बनाया पेज रखिए',
    start: 'मेरा पेज शुरू करें',
    sections: 'पेज के हिस्से',
    guest: 'आप Levuche बिना अकाउंट के आज़मा रहे हैं',
    buy: 'ऑनलाइन करने के लिए अपना पेज ख़रीदें',
    price: '₹900, एक बार',
  },
  {
    lang: 'gu',
    title: 'તમે બનાવેલું પેજ રાખો',
    start: 'મારું પેજ શરૂ કરો',
    sections: 'પેજના ભાગ',
    guest: 'તમે Levuche એકાઉન્ટ વગર અજમાવી રહ્યા છો',
    buy: 'ઓનલાઇન મૂકવા તમારું પેજ ખરીદો',
    price: '₹900, એક વાર',
  },
  {
    lang: 'mr',
    title: 'तुम्ही बनवलेलं पेज ठेवा',
    start: 'माझं पेज सुरू करा',
    sections: 'पेजचे भाग',
    guest: 'तुम्ही Levuche अकाउंटशिवाय वापरून बघताय',
    buy: 'ऑनलाइन टाकण्यासाठी तुमचं पेज विकत घ्या',
    price: '₹900, एकदाच',
  },
  {
    lang: 'bn',
    title: 'আপনার বানানো পেজটা রাখুন',
    start: 'আমার পেজ শুরু করুন',
    sections: 'পেজের অংশ',
    guest: 'আপনি অ্যাকাউন্ট ছাড়াই Levuche চেষ্টা করে দেখছেন',
    buy: 'অনলাইনে দিতে আপনার পেজ কিনুন',
    price: '₹900, একবার',
  },
  {
    lang: 'ta',
    title: 'நீங்கள் உருவாக்கிய பக்கத்தை வைத்துக்கொள்ளுங்கள்',
    start: 'என் பக்கத்தைத் தொடங்கு',
    sections: 'பக்கத்தின் பகுதிகள்',
    guest: 'கணக்கு இல்லாமல் Levuche ஐ முயற்சி செய்கிறீர்கள்',
    buy: 'ஆன்லைனில் போட உங்கள் பக்கத்தை வாங்குங்கள்',
    price: '₹900, ஒரே முறை',
  },
])
  test(`a page made on a home page in another language goes on in it, and can be put in English (${one.lang})`, async ({
    page,
  }) => {
    const ending = newHandle().slice(-6);
    const made = Buffer.from(
      JSON.stringify({
        v: 1,
        name: `Asha Tuition ${ending}`,
        named: true,
        address: `asha-tuition-${ending}`,
        blocks: [
          {
            type: 'creator-header',
            props: {
              name: `Asha Tuition ${ending}`,
              tagline: 'Class 8 to 10.',
            },
          },
          {
            type: 'collection',
            props: { items: [{ title: 'Maths', price: { value: '₹900' } }] },
          },
        ],
        places: [
          { x: 0, y: 0, w: 10, h: 5 },
          { x: 0, y: 5, w: 10, h: 8 },
        ],
      })
    ).toString('base64url');
    // In India, so the price is in rupees (currency.spec.ts).
    await page
      .context()
      .addCookies([{ name: 'lv-test-country', value: 'IN', url: APP }]);
    await page.goto(`${APP}/new?quick=1&made=1&lang=${one.lang}#made=${made}`);
    await expect(page.getByRole('heading', { name: one.title })).toBeVisible();
    await expectNoA11yViolations(page, 'main');
    await page.screenshot({ path: test.info().outputPath('start.png') });
    await page.getByRole('button', { name: one.start }).click();

    // The editor, its sections and a section's settings.
    await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?made=1$/);
    const id = page.url().split('/sites/')[1].split('/')[0];
    await expect(page.getByText(one.guest).first()).toBeAttached();
    await expect(page.getByText(one.sections).first()).toBeAttached();
    await expectNoA11yViolations(page);
    await page.screenshot({ path: test.info().outputPath('editor.png') });

    // The step that puts the page online, and its email step.
    await page.goto(`${APP}/sites/${id}/publish`);
    await expect(page.getByText(one.buy).first()).toBeVisible();
    await expect(page.locator('[data-buy]')).toContainText(one.price);
    await expect(page.locator('[data-buy]')).not.toContainText('$');
    await expectNoA11yViolations(page);
    await page.screenshot({
      path: test.info().outputPath('publish.png'),
      fullPage: true,
    });

    // Back to English with one choice, kept on the next screen.
    const language = page
      .locator('[data-language-switch]')
      .filter({ visible: true })
      .first();
    await expect(language).toHaveValue(one.lang);
    await language.selectOption('en');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Publish', exact: true })
    ).toBeVisible();
    await page.goto(`${APP}/sites/${id}/edit`);
    await expect(
      page.getByText('You’re trying Levuche as a guest').first()
    ).toBeAttached();
  });

test('making a showcase of an address with no page makes the page too', async ({
  page,
}) => {
  await signInAs(page, STAFF);
  const handle = newHandle();
  await page.goto(`${APP}/staff/showcases`);
  await openMakeForm(page);
  await page.getByLabel('The page’s address (its handle)').fill(handle);
  await page.getByLabel('The creator’s account').fill('@new.creator');
  await confirmWith(
    page,
    page.getByRole('button', { name: 'Make it a showcase' }),
    handle
  );
  await expect(page).toHaveURL(/done=made-new/);
  await expect(page.getByRole('status').first()).toContainText(
    'A new page was made at that address'
  );
  const [made] = d1<{ showcaseFor: string; status: string }>(
    `SELECT s.showcase_for AS showcaseFor, s.status FROM sites s
     JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
     WHERE h.handle = '${handle}'`
  );
  expect(made.showcaseFor).toBe('instagram:new.creator');
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await expect(page.locator(`[data-showcase="${handle}"]`)).toBeVisible();
});

test('a refused showcase says why in the form and keeps what was typed', async ({
  page,
}) => {
  await signInAs(page, STAFF);
  await page.goto(`${APP}/staff/showcases`);
  await openMakeForm(page);
  await page.getByLabel('The page’s address (its handle)').fill('ab');
  await page.getByLabel('The creator’s account').fill('@nobody.yet');
  await confirmWith(
    page,
    page.getByRole('button', { name: 'Make it a showcase' }),
    'ab'
  );
  const refused = page.locator('[data-make-refused="bad-handle"]');
  await expect(refused).toContainText('That address can’t be used');
  await expect(page.getByLabel('The page’s address (its handle)')).toHaveValue(
    'ab'
  );
  await expect(page.getByLabel('The creator’s account')).toHaveValue(
    '@nobody.yet'
  );
  await expectNoA11yViolations(page);
  await page.screenshot({
    path: test.info().outputPath('make-refused.png'),
    fullPage: true,
  });
});

test('a creator’s page can’t be made a showcase by a team member who isn’t on it', async ({
  page,
}) => {
  const handle = newHandle();
  await signInAs(page, newCreator());
  await makeSite(page, 'Not the team’s', handle);
  await signInAs(page, STAFF);
  await page.goto(`${APP}/staff/showcases`);
  await openMakeForm(page);
  await page.getByLabel('The page’s address (its handle)').fill(handle);
  await page.getByLabel('The creator’s account').fill('@not.the.teams');
  await confirmWith(
    page,
    page.getByRole('button', { name: 'Make it a showcase' }),
    handle
  );
  await expect(page.locator('[data-make-refused="not-member"]')).toContainText(
    'a page you can’t edit'
  );
  expect(
    d1<{ showcaseFor: string | null }>(
      `SELECT s.showcase_for AS showcaseFor FROM sites s
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE h.handle = '${handle}'`
    )
  ).toEqual([{ showcaseFor: null }]);
});

/**
 * Presses a staff showcase action (owner, 9 Dec 2026): its sheet offers no
 * button until the page's address is typed exactly; then it goes.
 */
async function confirmWith(page: Page, open: Locator, phrase: string) {
  await openRowMore(open);
  await open.click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet.locator('[data-confirm-button]')).toHaveCount(0);
  await sheet.locator('[data-confirm-input]').fill(phrase);
  await sheet.locator('[data-confirm-button]').click();
}

test('a page made for a showcase is listed before it is made one', async ({
  page,
}) => {
  await signInAs(page, STAFF);
  const handle = newHandle();
  await makeSite(page, `Not yet ${handle}`, handle);
  await page.goto(`${APP}/staff/showcases`);
  const waiting = page.locator(`[data-candidate="${handle}"]`);
  await expect(waiting).toBeVisible();
  await waiting.getByRole('link', { name: 'Make it a showcase' }).click();
  await expect(page.getByLabel('The page’s address (its handle)')).toHaveValue(
    handle
  );
  await expectNoA11yViolations(page);
  await page.getByLabel('The creator’s account').fill('@not.yet');
  await confirmWith(
    page,
    page.getByRole('button', { name: 'Make it a showcase' }),
    handle
  );
  await expect(page).toHaveURL(/done=made/);
  await expect(page.locator(`[data-candidate="${handle}"]`)).toHaveCount(0);
});

/**
 * Opens every row's More actions (#941), so an action that waits behind
 * one is in the page's accessibility tree: a closed disclosure's contents
 * aren't, so a role locator can't find them until it opens.
 */
async function openRowMore(action: Locator) {
  await action.page().evaluate(() => {
    for (const more of document.querySelectorAll<HTMLDetailsElement>(
      'details[data-row-more]'
    ))
      more.open = true;
  });
}
