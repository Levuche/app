import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { soundLesson } from './course-lesson';
import { teachingPage } from './courses';
import { d1 } from './database';
import { APP, newCreator, SITES } from './live-page';

/*
 * The lesson player (docs/COURSES.md, "The player"), in a frame as a lesson's
 * page shows it. It's played for real with a sound file: the test browser
 * has no decoder for the videos' own format, so a film's picture, quality
 * and captions over it are looked at by hand on dev, and its logic is in
 * sites/src/player/*.test.ts.
 */
test.skip(Boolean(process.env.E2E_BASE_URL), 'needs the local sites Worker');
test.describe.configure({ timeout: 120_000 });

/** A page of one origin with the player in it, which keeps what it's told. */
async function framed(page: Page, origin: string, address: string) {
  const at = `${origin}/made-up-lesson`;
  await page.route(at, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><title>A made-up lesson</title>
        <script>told = []; addEventListener('message', (e) => told.push([e.origin, e.data]))</script>
        <iframe src="${address}" title="Player" allow="fullscreen; picture-in-picture" style="width:640px;height:200px;border:0"></iframe>`,
    })
  );
  await page.goto(at);
  return page.frameLocator('iframe');
}
const toldOf = (page: Page) =>
  page.evaluate(
    () => (globalThis as unknown as { told: [string, { is: string }][] }).told
  );

async function lesson(
  page: Page,
  request: Parameters<typeof teachingPage>[1],
  seconds?: number
) {
  const workspace = await teachingPage(page, request, newCreator());
  const [site] = d1<{ id: string; seller: string }>(
    `SELECT id, seller_ref AS seller FROM sites WHERE workspace_id = '${workspace}'`
  );
  return soundLesson(workspace, site.id, site.seller, { seconds });
}

test('a learner plays a lesson, leaves, and goes on where they were', async ({
  page,
  request,
}) => {
  const made = await lesson(page, request);
  const wrong: string[] = [];
  page.on('console', (line) => {
    if (line.type() === 'error') wrong.push(line.text());
  });
  const player = await framed(page, SITES, await made.address('learner'));
  const where = player.getByRole('slider', { name: 'Where you are' });
  await player.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(where).toHaveAttribute('aria-valuetext', /^[3-9] seconds of/, {
    timeout: 15_000,
  });
  await expectNoA11yViolations(page);

  // Keys, speed and captions.
  await where.press('ArrowRight');
  await where.press('k');
  await expect(
    player.getByRole('button', { name: 'Play', exact: true })
  ).toBeVisible();
  await where.press('3');
  await expect(where).toHaveAttribute('aria-valuetext', /^18 seconds of 1 min/);
  await player.getByRole('button', { name: 'Captions' }).click();
  await expect(player.getByText('Automatic captions.')).toBeVisible();
  await expect(player.getByText('Made-up words.')).toBeVisible();
  await player.getByRole('button', { name: 'Settings' }).click();
  await player.getByLabel('Speed').selectOption('1.5');
  await player.getByLabel('Speed').press('Escape');
  await expect(player.getByLabel('Speed')).toBeHidden();
  expect(wrong).toEqual([]);

  // Its lesson is told where it is, at its own origin, and nothing else.
  expect(
    (await toldOf(page)).map(([from, { is }]) => [from, is])
  ).toContainEqual([SITES, 'position']);
  expect(await page.context().cookies(SITES)).toEqual([]);

  // The page said so as it closed; that may arrive after the next one asks.
  await expect(async () => {
    const again = await framed(page, SITES, await made.address('learner'));
    await expect(
      again.getByRole('slider', { name: 'Where you are' })
    ).toHaveAttribute('aria-valuetext', /^1[78] seconds of/, { timeout: 3000 });
    await expect(again.getByLabel('Speed')).toHaveValue('1.5');
  }).toPass();
});

test('watched to its end, the lesson is done, and the next one is offered', async ({
  page,
  request,
}) => {
  const made = await lesson(page, request, 8);
  const next = { title: 'The second knot', path: '/account/course/x/y' };
  const player = await framed(
    page,
    SITES,
    await made.address('learner', { next })
  );
  await player.getByRole('button', { name: 'Play', exact: true }).click();
  const link = player.getByRole('link', {
    name: 'Next lesson: The second knot',
  });
  await expect(link).toBeVisible({ timeout: 20_000 });
  await expect(link).toHaveAttribute('target', '_top');
  await expect
    .poll(async () => (await toldOf(page)).map(([, { is }]) => is))
    .toContain('done');
});

test('a third player stops the first, which can take its place again', async ({
  context,
  page,
  request,
}) => {
  const made = await lesson(page, request);
  const players = [];
  for (let n = 0; n < 3; n++) {
    const tab = n ? await context.newPage() : page;
    const player = await framed(tab, SITES, await made.address('learner'));
    await player.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(
      player.getByRole('button', { name: 'Pause', exact: true })
    ).toBeVisible();
    players.push(player);
  }
  const here = players[0].getByRole('button', { name: 'Watch here' });
  await expect(here).toBeVisible({ timeout: 30_000 });
  await here.click();
  await expect(here).toBeHidden();
  await expect(
    players[0].getByRole('button', { name: 'Pause', exact: true })
  ).toBeVisible();
});

test('only its own page may show it, and a copied address plays nothing', async ({
  page,
  request,
}) => {
  const made = await lesson(page, request);
  // The team's look is for the app, and a learner's isn't.
  const team = await framed(page, APP, await made.address('team'));
  await expect(
    team.getByRole('button', { name: 'Play', exact: true })
  ).toBeVisible();
  const stolen = await framed(page, APP, await made.address('learner'));
  await expect(
    stolen.getByRole('button', { name: 'Play', exact: true })
  ).toHaveCount(0);

  await page.goto(await made.address('learner'));
  await expect(
    page.getByText('This sound plays inside its lesson.')
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Open the lesson' })
  ).toBeVisible();
  await page.goto(`${await made.address('learner')}x`);
  await expect(
    page.getByText('This video isn’t available right now.')
  ).toBeVisible();
});
