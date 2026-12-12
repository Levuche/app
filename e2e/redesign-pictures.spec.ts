import { writeFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { APP, COOKIE, MOCK, SITES, livePage, newCreator } from './live-page';

/*
 * Before and after pictures for the app redesign (app#837). Runs only in
 * CI on a push to a docs/redesign-* branch, where the help-pictures job
 * keeps everything in test-results/help-pictures/ and pushes it to
 * guide-pictures/<branch>, so a session that can't run a browser can fetch
 * the pictures and put them on the redesign's issues and pull requests.
 *
 * Each screen at 390 and 1440 px in light and dark, and at 320 and 1024 px
 * in light (levuche-ui-review). Stand-in Buildbase only, so every name in
 * the pictures is made up. facts.json records the fonts the app and a
 * creator's page preview are drawn in, so a step can show that creator
 * pages didn't change.
 */
const branch = process.env.GITHUB_REF_NAME ?? '';
test.skip(
  !branch.startsWith('docs/redesign') || Boolean(process.env.E2E_BASE_URL),
  'only for the redesign pictures branch, on the stand-in server'
);

const OUT = join('test-results', 'help-pictures', 'redesign');
const SIZES = [
  { width: 390, height: 844, scheme: 'light' },
  { width: 390, height: 844, scheme: 'dark' },
  { width: 1440, height: 900, scheme: 'light' },
  { width: 1440, height: 900, scheme: 'dark' },
  { width: 320, height: 700, scheme: 'light' },
  { width: 1024, height: 768, scheme: 'light' },
] as const;

// Screens that keep asking the server (the editor's draft check, Stats)
// never go quiet, so a picture waits for the page and its fonts, not for
// the network. One screen that won't draw is noted and skipped, so it can't
// hold up the rest or the end-to-end job's time (it ran out once).
const missed: string[] = [];
// Pictures stop here, so the test always ends and keeps what it took.
const BUDGET = 280_000;
let started = 0;

async function pictures(page: Page, name: string, path: string) {
  for (const size of SIZES) {
    const file = `${name}-${size.width}-${size.scheme}.png`;
    if (Date.now() - started > BUDGET) {
      missed.push(`${file}: out of time`);
      continue;
    }
    try {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.emulateMedia({ colorScheme: size.scheme });
      await page.goto(path, { waitUntil: 'load', timeout: 20_000 });
      await page
        .locator('main')
        .first()
        .waitFor({ timeout: 5_000 })
        .catch(() => {});
      await settle(page);
      await page.waitForTimeout(400);
      await page.screenshot({
        path: join(OUT, file),
        animations: 'disabled',
        caret: 'hide',
        timeout: 15_000,
      });
    } catch (error) {
      missed.push(`${file}: ${String(error).split('\n')[0]}`);
    }
  }
}

// Waits for the fonts, but never long: a page that keeps loading fonts
// (or navigates away mid-wait) still gets its picture.
const settle = (page: Page) =>
  page
    .evaluate(() =>
      Promise.race([
        document.fonts.ready.then(() => true),
        new Promise((done) => setTimeout(() => done(false), 3000)),
      ])
    )
    .catch(() => false);

const font = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const style = getComputedStyle(el);
      return `${style.fontFamily} ${style.fontSize}`;
    })
    .catch(() => 'not on the screen');

test('pictures of the app for the redesign', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one run is enough');
  test.skip(testInfo.retry > 0, 'pictures are taken once');
  test.setTimeout(420_000);
  started = Date.now();
  // Nothing in here may wait without end, so the test always finishes.
  page.setDefaultTimeout(20_000);
  page.setDefaultNavigationTimeout(20_000);
  mkdirSync(OUT, { recursive: true });
  await page
    .context()
    .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);

  const makePage = async (
    name: string,
    handle = `t-${randomUUID().slice(0, 8)}`
  ) => {
    await page.goto('/new');
    await page.getByLabel('Page name').fill(name);
    await page.getByLabel('Address').fill(handle);
    await page.getByRole('button', { name: 'Make the page' }).click();
    await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
    return page
      .url()
      .split('/sites/')[1]
      .replace(/\/brand\?start=1$/, '');
  };
  const handle = `t-${randomUUID().slice(0, 8)}`;
  const id = await makePage('Corner Bakery', handle);
  await makePage('Weekend Market');
  await page.request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } });

  const screens: [string, string][] = [
    ['all-pages', '/'],
    ['new-page', '/new'],
    ['home', `/sites/${id}`],
    ['edit', `/sites/${id}/edit`],
    ['brand', `/sites/${id}/brand`],
    ['stats', `/sites/${id}/stats`],
    ['answers', `/sites/${id}/answers`],
    ['publish', `/sites/${id}/publish`],
    ['settings', `/sites/${id}/settings`],
    ['settings-name', `/sites/${id}/settings?open=name`],
    ['settings-links', `/sites/${id}/settings?open=links`],
    ['domain', `/sites/${id}/domain`],
    ['settings-policies', `/sites/${id}/settings?open=policies`],
    ['settings-more', `/sites/${id}/settings?open=more`],
    ['selling', `/sites/${id}/selling`],
    ['sales', `/sites/${id}/sales`],
    ['claim', '/claim'],
    ['affiliates', '/affiliates'],
    ['help', '/help'],
    ['staff', '/staff'],
    ['leads', '/staff/leads'],
    ['showcases', '/staff/showcases'],
    ['agents', '/agents'],
    ['controls', '/controls'],
    ['report', `/report/${handle}`],
    ['like', `/like/${handle}`],
  ];
  for (const [name, path] of screens) await pictures(page, name, path);

  // The editor with a section open: its settings in the right panel.
  for (const scheme of ['light', 'dark'] as const) {
    if (Date.now() - started > BUDGET) break;
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`/sites/${id}/edit`, { waitUntil: 'load' });
      // The first section may open by itself; a click would close it.
      await page.locator('[data-editor-block]').first().waitFor();
      if (!(await page.locator('[data-editor-settings]').first().isVisible()))
        await page
          .locator('[data-editor-block] h3 button')
          .first()
          .click({ timeout: 10_000 });
      // Wait for the section's settings, not just the click, so the picture
      // shows the open panel and not the row halfway open.
      await page
        .locator('[data-editor-settings]')
        .first()
        .waitFor({ state: 'visible', timeout: 10_000 });
      await settle(page);
      await page.waitForTimeout(400);
      await page.screenshot({
        path: join(OUT, `edit-open-1440-${scheme}.png`),
      });
    } catch {
      missed.push(`edit-open-1440-${scheme}.png`);
    }
  }

  // The side menu folded to icons (#904), then unfolded again.
  const origin = new URL(page.url()).origin;
  await page
    .context()
    .addCookies([{ name: 'lv-menu', value: 'folded', url: origin }]);
  for (const [name, path] of [
    ['home-folded', `/sites/${id}`],
    ['edit-folded', `/sites/${id}/edit`],
  ] as const) {
    for (const scheme of ['light', 'dark'] as const) {
      if (Date.now() - started > BUDGET) break;
      try {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path, { waitUntil: 'load' });
        await settle(page);
        await page.screenshot({
          path: join(OUT, `${name}-1440-${scheme}.png`),
        });
        if (name === 'home-folded') {
          // A place's tooltip, then the unfold button's (app#929).
          for (const [tip, target] of [
            ['tip-place', '[data-side-menu] [data-place]'],
            ['tip-unfold', '[data-fold-menu]'],
          ] as const) {
            await page.locator(target).first().hover();
            await page
              .locator('[data-tip-bubble][data-shown]')
              .waitFor({ timeout: 3_000 });
            await page.waitForTimeout(300);
            await page.screenshot({
              path: join(OUT, `${tip}-1440-${scheme}.png`),
              clip: { x: 0, y: 0, width: 480, height: 520 },
            });
            await page.mouse.move(900, 600);
            await page.waitForTimeout(300);
          }
        }
      } catch {
        missed.push(`${name}-1440-${scheme}.png`);
      }
    }
  }
  await page
    .context()
    .addCookies([{ name: 'lv-menu', value: 'open', url: origin }]);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page
    .goto(`/sites/${id}`, { waitUntil: 'load' })
    .catch(() => missed.push('facts: home didn’t load'));
  await page
    .locator('[data-site]')
    .first()
    .waitFor({ timeout: 15_000 })
    .catch(() => {});
  const homePreview = await font(page, '[data-site]');
  await page
    .goto(`/sites/${id}/edit`, { waitUntil: 'load' })
    .catch(() => missed.push('facts: the editor didn’t load'));
  await page
    .locator('[data-site]')
    .first()
    .waitFor({ timeout: 15_000 })
    .catch(() => {});
  const facts = {
    branch,
    commit: process.env.GITHUB_SHA ?? '',
    appBody: await font(page, 'body'),
    appHeading: await font(page, 'h1'),
    creatorPreview: await font(page, '[data-site]'),
    creatorPreviewHeading: await font(page, '[data-site] h1, [data-site] h2'),
    homePreview,
    missed,
  };
  writeFileSync(join(OUT, 'facts.json'), JSON.stringify(facts, null, 2));
});

// The team's table screens with rows in them (app#931): a showcase with a
// share link, so the search, filters and a tall row all show.
test('pictures of the team’s tables for the redesign', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one run is enough');
  test.skip(testInfo.retry > 0, 'pictures are taken once');
  test.setTimeout(180_000);
  page.setDefaultTimeout(20_000);
  mkdirSync(OUT, { recursive: true });
  const shot: string[] = [];
  try {
    await page
      .context()
      .addCookies([{ name: COOKIE, value: 'e2e-staff', url: APP }]);
    const handle = `t-${randomUUID().slice(0, 8)}`;
    await page.goto('/new');
    await page.getByLabel('Page name').fill(`Maya makes ${handle}`);
    await page.getByLabel('Address').fill(handle);
    await page.getByRole('button', { name: 'Make the page' }).click();
    await expect(page).toHaveURL(/\/brand\?start=1$/);
    await page.goto('/staff/showcases');
    const make = page.locator('[data-make-showcase]');
    if ((await make.getAttribute('open')) === null)
      await make.locator('> summary').click();
    await page.getByLabel('The page’s address (its handle)').fill(handle);
    await page
      .getByLabel('The creator’s account')
      .fill('https://www.instagram.com/maya.makes/');
    const confirm = async (open: ReturnType<Page['locator']>) => {
      await open.click();
      const sheet = page.locator('dialog[open]');
      await sheet.locator('[data-confirm-input]').fill(handle);
      await sheet.locator('[data-confirm-button]').click();
    };
    await confirm(page.getByRole('button', { name: 'Make it a showcase' }));
    const row = page.locator(`[data-showcase="${handle}"]`);
    await row.waitFor();
    await confirm(row.getByRole('button', { name: /^Make a (new )?link$/ }));
    await row.locator('[data-share-link]').waitFor();
  } catch (error) {
    shot.push(`setup: ${String(error).split('\n')[0]}`);
  }
  for (const [name, path] of [
    ['staff-showcases', '/staff/showcases'],
    ['staff-leads', '/staff/leads'],
  ] as const) {
    for (const size of [
      { width: 1440, height: 900, scheme: 'light' },
      { width: 1440, height: 900, scheme: 'dark' },
      { width: 390, height: 844, scheme: 'light' },
    ] as const) {
      const file = `${name}-${size.width}-${size.scheme}.png`;
      try {
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.emulateMedia({ colorScheme: size.scheme });
        await page.goto(path, { waitUntil: 'load' });
        await settle(page);
        await page.screenshot({ path: join(OUT, file), fullPage: true });
      } catch (error) {
        shot.push(`${file}: ${String(error).split('\n')[0]}`);
      }
    }
  }
  writeFileSync(join(OUT, 'staff-facts.json'), JSON.stringify(shot, null, 2));
});

// What a visitor who isn't signed in sees: a live page with Levuche's
// badge, Report a page, Make a page like this one, a showcase link and Help.
test('pictures of the visitor screens for the redesign', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one run is enough');
  test.skip(testInfo.retry > 0, 'pictures are taken once');
  test.setTimeout(240_000);
  page.setDefaultTimeout(20_000);
  mkdirSync(OUT, { recursive: true });
  const notes: string[] = [];
  let handle = '';
  let share = '';
  try {
    await page
      .context()
      .addCookies([{ name: COOKIE, value: newCreator(), url: APP }]);
    ({ handle } = await livePage(page, request, 'Maya makes bread'));
  } catch (error) {
    notes.push(`live page: ${String(error).split('\n')[0]}`);
  }
  try {
    await page.context().clearCookies();
    await page
      .context()
      .addCookies([{ name: COOKIE, value: 'e2e-staff', url: APP }]);
    const shown = `v-${randomUUID().slice(0, 8)}`;
    await page.goto('/new');
    await page.getByLabel('Page name').fill('Maya makes cakes');
    await page.getByLabel('Address').fill(shown);
    await page.getByRole('button', { name: 'Make the page' }).click();
    await expect(page).toHaveURL(/\/brand\?start=1$/);
    await page.goto('/staff/showcases');
    const make = page.locator('[data-make-showcase]');
    if ((await make.getAttribute('open')) === null)
      await make.locator('> summary').click();
    await page.getByLabel('The page’s address (its handle)').fill(shown);
    await page
      .getByLabel('The creator’s account')
      .fill('https://www.instagram.com/maya.makes/');
    const confirm = async (open: ReturnType<Page['locator']>) => {
      await open.click();
      const sheet = page.locator('dialog[open]');
      await sheet.locator('[data-confirm-input]').fill(shown);
      await sheet.locator('[data-confirm-button]').click();
    };
    await confirm(page.getByRole('button', { name: 'Make it a showcase' }));
    const row = page.locator(`[data-showcase="${shown}"]`);
    await row.waitFor();
    await confirm(row.getByRole('button', { name: /^Make a (new )?link$/ }));
    share = await row.locator('[data-share-link]').inputValue();
  } catch (error) {
    notes.push(`showcase: ${String(error).split('\n')[0]}`);
  }
  await page.context().clearCookies();
  const screens: [string, string][] = [
    ['visitor-help', '/help'],
    ...(handle
      ? ([
          ['visitor-live', `${SITES}/${handle}`],
          ['visitor-report', `/report/${handle}`],
          ['visitor-like', `/like/${handle}`],
        ] as [string, string][])
      : []),
    ...(share
      ? ([['visitor-showcase', new URL(share).pathname]] as [string, string][])
      : []),
  ];
  for (const [name, path] of screens) {
    for (const size of [
      { width: 1440, height: 900, scheme: 'light' },
      { width: 390, height: 844, scheme: 'light' },
      { width: 390, height: 844, scheme: 'dark' },
    ] as const) {
      const file = `${name}-${size.width}-${size.scheme}.png`;
      try {
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.emulateMedia({ colorScheme: size.scheme });
        await page.goto(path, { waitUntil: 'load' });
        await settle(page);
        await page.screenshot({ path: join(OUT, file), fullPage: true });
      } catch (error) {
        notes.push(`${file}: ${String(error).split('\n')[0]}`);
      }
    }
  }
  writeFileSync(
    join(OUT, 'visitor-facts.json'),
    JSON.stringify(notes, null, 2)
  );
});
