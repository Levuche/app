import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, livePage, newCreator, signInAs, SITES } from './live-page';

// A creator uses the sections read from other sites (#253), start to
// finish: adds each from Add a section, types its link, reads it with its
// button, publishes, and a visitor sees it on the live page. Then what
// they're told when the site is slow, limits how often it answers, is down
// or the link is wrong. The sites are stand-ins (e2e/app-stand-in-web.mjs).

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in sites, the stand-in Buildbase and the sites Worker.'
);

const SECTIONS = [
  {
    type: 'latest-videos',
    setting: 'channel',
    link: 'https://www.youtube.com/@e2e-riya',
    button: 'Get the newest videos',
    shows: 'Centring clay',
  },
  {
    type: 'latest-posts',
    setting: 'feed',
    link: 'https://e2e-blog.example.org/feed',
    button: 'Get the newest posts',
    shows: 'Why I fire twice',
  },
  {
    type: 'podcast-episodes',
    setting: 'feed',
    link: 'https://e2e-show.example.org/rss',
    button: 'Get the newest episodes',
    shows: 'Selling at a market',
  },
  {
    type: 'repo-card',
    setting: 'repo',
    link: 'https://github.com/e2e-riya/kiln-log',
    button: 'Read from GitHub',
    shows: 'Keeps kiln-log in order.',
  },
  {
    type: 'repo-list',
    setting: 'profile',
    link: 'https://github.com/e2e-riya',
    button: 'Read from GitHub',
    shows: 'Keeps glaze in order.',
  },
  {
    type: 'package-stats',
    setting: 'package',
    link: 'https://www.npmjs.com/package/e2e-kiln',
    button: 'Read from npm',
    shows: '2.4.1',
  },
  {
    type: 'contribution-graph',
    setting: 'profile',
    link: 'https://github.com/e2e-riya',
    button: 'Read from GitHub',
    shows: '364 contributions',
  },
  {
    type: 'live-status',
    setting: 'channel',
    link: 'https://www.twitch.tv/e2e_riya',
    button: 'Check Twitch now',
    shows: 'Glazing the big plates',
  },
] as const;
type Section = (typeof SECTIONS)[number];

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

/** On a phone the sections and the preview take turns. */
async function show(page: Page, name: 'Sections' | 'Preview') {
  const tab = page
    .locator('[data-editor-tabs]')
    .getByRole('button', { name, exact: true });
  if (await tab.isVisible()) await tab.click();
}

/** Adds a section from the list; it opens, ready for its link. */
async function add(page: Page, { type }: Section) {
  await show(page, 'Sections');
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet.locator(`[data-section="${type}"]`).click();
  await expect(sheet).toBeHidden();
  await saved(page);
}

/** The open section's button and what it says. */
const reading = (page: Page) => page.locator('[data-read-again]');

async function typeLink(page: Page, setting: string, link: string) {
  const box = page.locator(`[data-setting="${setting}"] input`).first();
  await box.fill(link);
  await box.blur();
  await saved(page);
}

test('each live section is added, read, published and seen by a visitor', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Live sections');
  await page.goto(`${APP}/sites/${id}/edit`);
  for (const section of SECTIONS) {
    await add(page, section);
    await typeLink(page, section.setting, section.link);
    await reading(page)
      .getByRole('button', { name: section.button, exact: true })
      .click();
    await expect(reading(page).getByRole('status'), section.type).toHaveText(
      'Up to date as of now.'
    );
    await expect(
      page.locator(`[data-preview-screen] [data-block="${section.type}"]`),
      section.type
    ).toContainText(section.shows);
  }
  await saved(page);
  await expectNoA11yViolations(page);

  await page.goto(`${APP}/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );
  await page.context().clearCookies();
  await page.goto(`${SITES}/${handle}`);
  for (const { type, shows } of SECTIONS) {
    const block = page.locator(`[data-block="${type}"]`);
    await expect(block, type).toHaveCount(1);
    await expect(block, type).toContainText(shows);
  }
});

test('a slow, limited, down or wrong site is said plainly, and nothing is lost', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Trouble reading');
  await page.goto(`${APP}/sites/${id}/edit`);
  const repo = SECTIONS.find((one) => one.type === 'repo-card')!;
  await add(page, repo);
  const read = reading(page).getByRole('button', { name: repo.button });
  const says = reading(page).getByRole('status');

  // No link yet: nothing to read.
  await expect(read).toBeDisabled();

  // Slow: it says it's reading and can't be pressed twice, then it's there.
  await typeLink(page, 'repo', 'https://github.com/e2e-riya/kiln-slow');
  await read.click();
  await expect(says).toHaveText('Reading…');
  await expect(read).toBeDisabled();
  await expect(says).toHaveText('Up to date as of now.');
  const drawn = page.locator('[data-preview-screen] [data-block="repo-card"]');
  await expect(drawn).toContainText('Keeps kiln-slow in order.');

  for (const [name, words] of [
    ['kiln-limited', /GitHub is limiting how often it answers just now/],
    ['kiln-down', /GitHub didn’t answer with that repository/],
  ] as const) {
    await typeLink(page, 'repo', `https://github.com/e2e-riya/${name}`);
    await read.click();
    await expect(says).toHaveText(words);
    await expect(read).toBeEnabled();
  }

  // Back to the first link: what was read from it is still there.
  await typeLink(page, 'repo', 'https://github.com/e2e-riya/kiln-slow');
  await expect(drawn).toContainText('Keeps kiln-slow in order.');

  // A link of another kind says what to use instead.
  await typeLink(page, 'repo', 'https://example.com/not-a-repository');
  await read.click();
  await expect(says).toContainText('Use a repository’s link');
  await expectNoA11yViolations(page);
});
