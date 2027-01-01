import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import {
  coursesOf,
  makeCourse,
  outlineOf,
  outlineSaved,
  teachingPage,
} from './courses';
import { expectCleanLayout } from './layout';
import { newCreator, signInAs } from './live-page';
import { pagePlace } from './shell';

// Writing a course (docs/COURSES.md, "The builder"): the list, New course,
// the outline by hand, by keyboard and from a list, details, when lessons
// open, finishing, roles, and two people at once. Against the stand-in
// Buildbase server and a local D1, on a desktop and a phone. Every course
// here is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);
test.setTimeout(90_000);

const LIST = `Week 1
   Welcome
   Your tools
Week 2
   The first loaf`;

/** Brings LIST in through "Paste a list". */
async function pasteList(page: Page, list = LIST) {
  await page.getByRole('button', { name: 'Paste a list' }).click();
  const dialog = page.getByRole('dialog', { name: 'Paste a list of lessons' });
  await dialog.getByLabel('Your list').fill(list);
  await dialog
    .getByRole('button', { name: 'Check it before you add it' })
    .click();
  await dialog.locator('[data-bring-add]').click();
  await expect(dialog).toBeHidden();
  await outlineSaved(page);
}

const rowNamed = (page: Page, title: string) =>
  page.locator('[data-outline-list] > li').filter({
    has: page.getByRole('button', { name: title, exact: true }),
  });

test('a new creator gets from nothing to an outline', async ({
  page,
  request,
}, testInfo) => {
  const id = await teachingPage(page, request, newCreator());
  await page.goto(coursesOf(id));
  await expect(page.locator('[data-courses-empty]')).toContainText(
    'Teach what you know'
  );
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'courses-empty');

  // Nothing filled in: each box says so, and the first one is gone to.
  await page.locator('[data-new-course]').first().click();
  await page.getByRole('button', { name: 'Make the course' }).click();
  await expect(page.getByLabel('What is it called?')).toBeFocused();
  await expect(page.getByLabel('What is it called?')).toHaveAttribute(
    'aria-invalid',
    'true'
  );
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'new-course');

  // A subject that can't be sold yet says so at once.
  await page
    .getByLabel('Subject')
    .selectOption({ label: 'Health and medicine' });
  await expect(page.locator('[data-closed-subject]')).toContainText(
    'You can write this course, but not sell it yet'
  );

  const course = await makeCourse(page, id, 'Sourdough for beginners');
  await expect(page.locator('[data-outline]')).toContainText(
    'Add your first lessons'
  );
  await page.locator('[data-add-lesson]').click();
  const box = page.getByLabel('Name of the next one');
  for (const title of ['Welcome', 'Your tools']) {
    await box.fill(title);
    await box.press('Enter');
    await expect(box).toBeFocused();
    await expect(box).toHaveValue('');
  }
  await box.press('Escape');
  await outlineSaved(page);
  expect(await outlineOf(page)).toEqual(['1:Welcome', '1:Your tools']);
  await page.reload();
  expect(await outlineOf(page)).toEqual(['1:Welcome', '1:Your tools']);

  await page.goto(coursesOf(id));
  await expect(page.locator(`[data-course-row="${course}"]`)).toContainText(
    '2 lessons'
  );
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'courses-list');
});

test('a pasted list becomes sections and lessons, moved by keyboard', async ({
  page,
  request,
}, testInfo) => {
  const id = await teachingPage(page, request, newCreator());
  await makeCourse(page, id, 'Bread in two weeks');
  await pasteList(page);
  expect(await outlineOf(page)).toEqual([
    '1:Week 1',
    '2:Welcome',
    '2:Your tools',
    '1:Week 2',
    '2:The first loaf',
  ]);
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'outline');

  // Up, out of the section and into it again, the cursor staying on it.
  const handle = page.getByRole('button', { name: 'Move Your tools' });
  await handle.focus();
  await handle.press('Alt+ArrowUp');
  await expect(handle).toBeFocused();
  await expect(page.locator('[data-outline-said]')).toHaveText(
    'Your tools is now 1 of 2 in Week 1.'
  );
  await handle.press('Alt+ArrowLeft');
  expect(await outlineOf(page)).toEqual([
    '1:Week 1',
    '2:Welcome',
    '1:Your tools',
    '1:Week 2',
    '2:The first loaf',
  ]);
  await handle.press('Alt+ArrowRight');
  await expect(handle).toBeFocused();
  await outlineSaved(page);
  await page.locator('[data-undo]').click();
  await page.locator('[data-undo]').click();
  await page.locator('[data-undo]').click();
  await outlineSaved(page);
  await page.reload();
  expect(await outlineOf(page)).toEqual([
    '1:Week 1',
    '2:Welcome',
    '2:Your tools',
    '1:Week 2',
    '2:The first loaf',
  ]);

  // The same from the menu, the way a phone does it.
  await rowNamed(page, 'Welcome')
    .getByRole('button', { name: 'More for Welcome' })
    .click();
  await page.getByRole('menuitem', { name: 'Move to…' }).click();
  const moving = page.getByRole('dialog', { name: 'Move “Welcome” to' });
  await moving.getByRole('radio', { name: 'The end of Week 2' }).check();
  await expectNoA11yViolations(page);
  await moving.getByRole('button', { name: 'Move it' }).click();
  await outlineSaved(page);
  expect(await outlineOf(page)).toEqual([
    '1:Week 1',
    '2:Your tools',
    '1:Week 2',
    '2:The first loaf',
    '2:Welcome',
  ]);
});

test('dragging a lesson moves it', async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'A phone uses Move to…');
  const id = await teachingPage(page, request, newCreator());
  await makeCourse(page, id, 'Bread by hand');
  await pasteList(page);
  const from = page.getByRole('button', { name: 'Move The first loaf' });
  const to = rowNamed(page, 'Welcome');
  const [start, end] = [await from.boundingBox(), await to.boundingBox()];
  await page.mouse.move(start!.x + 8, start!.y + 8);
  await page.mouse.down();
  await page.mouse.move(end!.x + 60, end!.y + 20, { steps: 8 });
  await page.mouse.move(end!.x + 60, end!.y + 4, { steps: 4 });
  await expect(page.locator('[data-drop]')).toHaveCount(1);
  await page.mouse.up();
  await outlineSaved(page);
  expect(await outlineOf(page)).toEqual([
    '1:Week 1',
    '2:The first loaf',
    '2:Welcome',
    '2:Your tools',
    '1:Week 2',
  ]);
});

test('rename, duplicate, delete, undo and put back', async ({
  page,
  request,
}) => {
  const id = await teachingPage(page, request, newCreator());
  await makeCourse(page, id, 'Bread, again');
  await pasteList(page);
  const more = (title: string) =>
    page.getByRole('button', { name: `More for ${title}`, exact: true });

  await more('Welcome').click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  const box = page.getByLabel('New name for Welcome');
  await box.fill('Say hello');
  await box.press('Enter');
  await expect(rowNamed(page, 'Say hello')).toBeVisible();

  await more('Say hello').click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(rowNamed(page, 'Say hello (copy)')).toBeVisible();

  await more('Week 2').click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(rowNamed(page, 'The first loaf')).toHaveCount(0);
  await outlineSaved(page);
  await page.locator('[data-undo]').click();
  await expect(rowNamed(page, 'The first loaf')).toBeVisible();

  await more('Week 2').click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await outlineSaved(page);
  await page.reload();
  await page
    .getByRole('button', { name: 'More for Lessons', exact: true })
    .click();
  await page.getByRole('menuitem', { name: 'Deleted lessons' }).click();
  const removed = page.getByRole('dialog', { name: 'Deleted lessons' });
  await expect(removed).toContainText('Week 2');
  await expectNoA11yViolations(page);
  await removed
    .getByRole('button', { name: /Put back/ })
    .first()
    .click();
  await expect(removed).not.toContainText('Week 2');
  await page.keyboard.press('Escape');
  await expect(rowNamed(page, 'The first loaf')).toBeVisible();
});

test('settings of a lesson, and the whole schedule by day', async ({
  page,
  request,
}, testInfo) => {
  const id = await teachingPage(page, request, newCreator());
  const course = await makeCourse(page, id, 'A loaf a week');
  await pasteList(page);
  await page.getByRole('button', { name: 'More for Welcome' }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  const settings = page.locator('[data-item-settings]');
  await settings.getByText('Free for anyone to see').click();
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(rowNamed(page, 'Welcome')).toContainText('Free preview');
  await outlineSaved(page);

  await page.locator('[data-course-tab="schedule"]').click();
  await expect(page).toHaveURL(new RegExp(`${course}/schedule$`));
  await page.getByRole('radio', { name: 'A bit at a time' }).check();
  await page.locator('[data-use-plan]').click();
  await page
    .getByRole('dialog', { name: 'Change when lessons open?' })
    .getByRole('button', { name: 'Use this' })
    .click();
  await expect(page.locator('[data-group="7"]')).toContainText(
    'The first loaf'
  );
  await expect(page.locator('[data-schedule]')).toHaveAttribute(
    'data-save',
    'saved'
  );
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'schedule');
  await page.reload();
  await expect(page.locator('[data-group="7"]')).toContainText(
    'The first loaf'
  );
});

test('details save as they are typed, and unfinished ones say so', async ({
  page,
  request,
}, testInfo) => {
  const id = await teachingPage(page, request, newCreator());
  const course = await makeCourse(page, id, 'Bread with details');
  await page.goto(`${coursesOf(id)}/${course}/details`);
  const lines = page.locator('[data-lines="outcomes"]');
  await lines.getByRole('button', { name: 'Add a line' }).click();
  await lines
    .getByRole('textbox')
    .first()
    .fill('Bake a loaf with a good crust');
  await lines.getByRole('textbox').first().press('Enter');
  await lines.getByRole('textbox').nth(1).fill('Keep a starter alive');
  const form = page.locator('[data-details]');
  await expect(form).toHaveAttribute('data-save', 'saved');

  const things = page.locator('[data-cards="materials"]');
  await things.getByRole('button', { name: 'Add a thing' }).click();
  await things.getByLabel('What is it?').fill('A scale');
  await things.getByLabel('Link to it').fill('not a link');
  await things.getByLabel('Link to it').blur();
  await expect(things).toContainText('Not saved yet.');
  await things.getByLabel('Link to it').fill('https://example.com/scale');
  await expect(things).not.toContainText('Not saved yet.');
  await expect(form).toHaveAttribute('data-save', 'saved');
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'course-details');

  await page.reload();
  await expect(lines.getByRole('textbox')).toHaveCount(2);
  await expect(things.getByLabel('Link to it')).toHaveValue(
    'https://example.com/scale'
  );

  await page.locator('[data-course-tab="finish"]').click();
  await expect(page.locator('[data-finish]')).toBeVisible();
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'course-finish');
});

test('a viewer looks, an editor writes, a stranger sees nothing', async ({
  page,
  request,
}) => {
  const [owner, editor, viewer] = [newCreator(), newCreator(), newCreator()];
  const id = await teachingPage(page, request, owner, {
    [editor]: 'editor',
    [viewer]: 'viewer',
  });
  const course = await makeCourse(page, id, 'Team bread');
  await pasteList(page);

  // An editor has no Store in the menu, so Courses is a place of its own.
  await signInAs(page, editor);
  await page.goto(coursesOf(id));
  await expect(await pagePlace(page, 'Courses')).toHaveAttribute(
    'aria-current',
    'page'
  );
  await page.goto(`${coursesOf(id)}/${course}`);
  await expect(page.locator('[data-add-lesson]')).toBeVisible();

  await signInAs(page, viewer);
  await page.goto(`${coursesOf(id)}/${course}`);
  await expect(page.locator('[data-outline-list] > li')).toHaveCount(5);
  for (const gone of [
    '[data-add-lesson]',
    '[data-handle]',
    '[data-row-menu]',
    '[data-undo]',
  ])
    await expect(page.locator(gone)).toHaveCount(0);
  await page.goto(`${coursesOf(id)}/${course}/details`);
  await expect(page.getByLabel('What is it called?')).toBeDisabled();
  await page.goto(coursesOf(id));
  await expect(page.locator('[data-new-course]')).toHaveCount(0);

  await signInAs(page, newCreator());
  await page.goto(`${coursesOf(id)}/${course}`);
  await expect(page.locator('[data-outline]')).toHaveCount(0);
});

test('two people on one outline both keep their changes', async ({
  page,
  request,
  browser,
}) => {
  const [owner, editor] = [newCreator(), newCreator()];
  const id = await teachingPage(page, request, owner, { [editor]: 'editor' });
  await makeCourse(page, id, 'Shared bread');
  await pasteList(page);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, editor);
  await other.goto(page.url());
  await expect(rowNamed(other, 'Welcome')).toBeVisible();

  await page.locator('[data-add-lesson]').click();
  const box = page.getByLabel('Name of the next one');
  await box.fill('From the owner');
  await box.press('Enter');
  await outlineSaved(page);
  // The other's screen is a change behind; its own still lands.
  await other.getByRole('button', { name: 'Welcome', exact: true }).press('F2');
  await other.getByLabel('New name for Welcome').fill('From the editor');
  await other.getByLabel('New name for Welcome').press('Enter');
  await outlineSaved(other);
  await expect(rowNamed(other, 'From the owner')).toBeVisible();
  await page.reload();
  await expect(rowNamed(page, 'From the editor')).toBeVisible();
  await expect(rowNamed(page, 'From the owner')).toBeVisible();
  await other.context().close();
});

test('604 lessons stay quick', async ({ page, request }) => {
  const id = await teachingPage(page, request, newCreator());
  await makeCourse(page, id, 'A very long course');
  const list = Array.from({ length: 604 }, (_, i) =>
    i % 25 === 0
      ? `Part ${i / 25 + 1}\n   Lesson ${i + 1}`
      : `   Lesson ${i + 1}`
  ).join('\n');
  await pasteList(page, list);
  await page.reload();
  // Only the first section is open, so a phone has little to draw.
  await expect(page.locator('[data-outline-list] > li')).toHaveCount(25 + 25);
  await page.getByLabel('Find a lesson').fill('Lesson 604');
  await expect(rowNamed(page, 'Lesson 604')).toBeVisible();
  await page.getByLabel('Find a lesson').fill('');
  const started = Date.now();
  await page
    .getByRole('button', { name: 'Move Lesson 2', exact: true })
    .press('Alt+ArrowUp');
  await expect(page.locator('[data-outline-said]')).toContainText(
    'Lesson 2 is now 1 of 25'
  );
  expect(Date.now() - started).toBeLessThan(2_000);
  await outlineSaved(page);
});
