import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations, expectTips } from './a11y';
import {
  coursesOf,
  lessonSaved,
  makeCourse,
  openNew,
  partsOf,
  teachingPage,
} from './courses';
import { expectCleanLayout } from './layout';
import { newCreator, signInAs } from './live-page';

// Writing a lesson, a quiz and an assignment, and publishing them
// (docs/COURSES.md, "The builder"): every kind of part, files, captions,
// moving by hand and by keyboard, undo, two people at once, older versions,
// roles. Against the stand-in Buildbase server and a local D1, on a desktop
// and a phone. Every course here is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);
test.setTimeout(90_000);

const PDF = '%PDF-1.7 made up';
const textBox = (page: Page) => page.getByRole('textbox', { name: 'Text' });

/** Picks a kind in "What do you want to add?", opened at the end. */
async function addPart(page: Page, kind: string) {
  await page.locator('[data-list="parts"] [data-add-more]').click();
  const sheet = page.getByRole('dialog', { name: 'What do you want to add?' });
  await sheet.locator(`[data-add-kind="${kind}"]`).click();
  await expect(sheet).toBeHidden();
}

test('a new lesson is a box to write in; what’s written stays', async ({
  page,
  request,
}, testInfo) => {
  const id = await teachingPage(page, request, newCreator());
  await makeCourse(page, id, 'Bread');
  await openNew(page, 'Welcome');
  expect(await partsOf(page)).toEqual(['text']);
  await expect(page.locator('[data-add-quick="video"]')).toBeVisible();
  await expectNoA11yViolations(page);
  await expectTips(page);
  await expectCleanLayout(page, testInfo, 'lesson-new');

  await textBox(page).click();
  await page.keyboard.type('Flour, water, salt.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Nothing else.');
  // A table with its own buttons, and out of it again with Tab.
  await page.getByRole('button', { name: 'More for this text' }).click();
  await page.getByRole('menuitem', { name: 'Table', exact: true }).click();
  await page.keyboard.type('Flour');
  await page.keyboard.press('Tab');
  await page.keyboard.type('500 g');
  await expect(page.locator('[data-table-bar]')).toBeVisible();
  await page.getByRole('button', { name: 'Add a row' }).click();
  await expect(textBox(page).locator('tr')).toHaveCount(4);
  await lessonSaved(page);

  await addPart(page, 'checklist');
  await page.getByLabel('Line 1').fill('A tin');
  await page.getByLabel('Line 1').press('Enter');
  await expect(page.getByLabel('Line 2')).toBeFocused();
  await page.getByLabel('Line 2').fill('A scale');
  await addPart(page, 'link');
  await page.getByLabel('Words people press').fill('Where I buy flour');
  await page.getByLabel('Address', { exact: true }).fill('example');
  await expect(page.locator('[data-card="link"]')).toContainText(
    'Not saved yet.'
  );
  await page
    .getByLabel('Address', { exact: true })
    .fill('https://example.com/flour');
  await expect(page.locator('[data-not-saved]')).toHaveCount(0);
  await page.getByLabel('Notes for yourself').fill('Film this again');
  await lessonSaved(page);
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'lesson-parts');

  await page.reload();
  expect(await partsOf(page)).toEqual(['text', 'checklist', 'link']);
  await expect(textBox(page)).toContainText('Nothing else.');
  await expect(textBox(page).locator('tr')).toHaveCount(4);
  await expect(page.getByLabel('Line 2')).toHaveValue('A scale');
  await expect(page.getByLabel('Notes for yourself')).toHaveValue(
    'Film this again'
  );
});

test('parts are moved by keyboard, duplicated, deleted and put back', async ({
  page,
  request,
}) => {
  const id = await teachingPage(page, request, newCreator());
  await makeCourse(page, id, 'Bread');
  await openNew(page, 'Welcome');
  await textBox(page).click();
  await page.keyboard.type('First.');
  await addPart(page, 'checklist');
  await page.getByLabel('Line 1').fill('A tin');
  await lessonSaved(page);

  const handle = page.getByRole('button', { name: 'Move Checklist, part 2' });
  await handle.focus();
  await handle.press('Alt+ArrowUp');
  expect(await partsOf(page)).toEqual(['checklist', 'text']);
  await expect(page.locator('[data-list-said]')).toHaveText(
    'Checklist, part 2 is now 1 of 2.'
  );
  await expect(
    page.getByRole('button', { name: 'Move Checklist, part 1' })
  ).toBeFocused();

  await page
    .getByRole('button', { name: 'More for Checklist, part 1' })
    .click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  expect(await partsOf(page)).toEqual(['checklist', 'checklist', 'text']);
  await page.getByRole('button', { name: 'More for Text, part 3' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  expect(await partsOf(page)).toEqual(['checklist', 'checklist']);
  await lessonSaved(page);
  await page.locator('[data-list="parts"] [data-undo]').click();
  expect(await partsOf(page)).toEqual(['checklist', 'checklist', 'text']);
  await expect(textBox(page)).toContainText('First.');

  // Between two: the sheet opens there, and what's picked goes there.
  await page.locator('[data-add-here]').first().click();
  await page.locator('[data-add-kind="link"]').click();
  expect(await partsOf(page)).toEqual([
    'checklist',
    'link',
    'checklist',
    'text',
  ]);
  await expect(page.getByLabel('Words people press')).toBeFocused();
});

test('a file goes in where it’s chosen, and says what happened to it', async ({
  page,
  request,
}) => {
  const id = await teachingPage(page, request, newCreator());
  await makeCourse(page, id, 'Bread');
  await openNew(page, 'Welcome');
  const chooser = page.waitForEvent('filechooser');
  await addPart(page, 'pdf');
  await (
    await chooser
  ).setFiles({
    name: 'Recipe.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(PDF),
  });
  const card = page.locator('[data-card="pdf"]');
  await expect(card).toContainText('Recipe.pdf');
  await expect(card.getByRole('link', { name: 'Open the file' })).toBeVisible();
  await lessonSaved(page);
  await page.reload();
  await expect(card).toContainText('Recipe.pdf');

  // Another kind of file is refused before it's sent.
  await card.locator('[data-file-input]').setInputFiles({
    name: 'Loaf.png',
    mimeType: 'image/png',
    buffer: Buffer.from('not a picture'),
  });
  await expect(card).toContainText('That’s another kind of file');
  // One that isn't what its name says is said to be so, with another way.
  await card.locator('[data-file-input]').setInputFiles({
    name: 'Broken.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('no pdf at all'),
  });
  await expect(card).toContainText('This isn’t a PDF');
  await expect(
    card.getByRole('button', { name: 'Use another file' })
  ).toBeVisible();
  await expectNoA11yViolations(page);
});

test('YouTube only in a free lesson, and Publish says so', async ({
  page,
  request,
}, testInfo) => {
  const id = await teachingPage(page, request, newCreator());
  const course = await makeCourse(page, id, 'Bread');
  const lesson = await openNew(page, 'Welcome');
  await addPart(page, 'embed');
  await page
    .getByLabel('Address of the video or player')
    .fill('https://youtu.be/dQw4w9WgXcQ');
  await expect(page.locator('[data-youtube-not-free]')).toBeVisible();
  await lessonSaved(page);
  await expectNoA11yViolations(page);

  await page.locator('[data-course-tab="publish"]').click();
  await expect(page.locator('[data-stop="youtube-not-free"]')).toContainText(
    'Welcome'
  );
  await expect(page.locator('[data-publish-go]')).toBeDisabled();
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'publish-stopped');
  await page.getByRole('link', { name: 'Go there: Welcome' }).click();
  await expect(page).toHaveURL(lesson);
  await page.getByRole('switch', { name: 'Free for anyone to see' }).check({
    force: true,
  });
  await expect(page.locator('[data-youtube-not-free]')).toHaveCount(0);
  await lessonSaved(page);
  await page.goto(`${coursesOf(id)}/${course}/publish`);
  await expect(page.locator('[data-stops]')).toHaveCount(0);
  await expect(page.locator('[data-publish-go]')).toBeEnabled();
});

test('a quiz is written, checked and tried', async ({
  page,
  request,
}, testInfo) => {
  const id = await teachingPage(page, request, newCreator());
  await makeCourse(page, id, 'Bread');
  await openNew(page, 'What do you know?', 'Quiz');
  const first = page.locator('[data-list="questions"] > ol > li').first();
  await first.getByLabel('The question').fill('Which flour rises most?');
  await first.getByLabel('Answer 1', { exact: true }).fill('Rye');
  await first.getByLabel('Answer 1', { exact: true }).press('Enter');
  await first.getByLabel('Answer 2', { exact: true }).fill('Wheat');
  await expect(first).toContainText('Say which answer is right.');
  await expect(page.locator('[data-quiz-check="1"]')).toBeVisible();
  await first.getByLabel('Answer 2 is right').check();
  await expect(page.locator('[data-quiz-check="0"]')).toContainText(
    'Every question can be answered right.'
  );

  await page.locator('[data-add-question]').click();
  const second = page.locator('[data-list="questions"] > ol > li').nth(1);
  await expect(second.getByLabel('The question')).toBeFocused();
  await second.getByLabel('The question').fill('How many grams of salt?');
  await second
    .getByLabel('How is it answered?')
    .selectOption({ label: 'Type a number' });
  await second.getByLabel('The right number').fill('10');
  await second.getByLabel('How far off may it be?').fill('1');
  await page.getByLabel(/^Pass mark, in percent/).fill('60');
  await page
    .getByLabel('When do people see the right answers?')
    .selectOption({ label: 'Once they pass' });
  await lessonSaved(page);
  await expectNoA11yViolations(page);
  await expectTips(page);
  await expectCleanLayout(page, testInfo, 'quiz');

  await page.locator('[data-quiz-try]').click();
  const sheet = page.getByRole('dialog', { name: 'Try it yourself' });
  await sheet.getByRole('radio', { name: 'Rye' }).check({ force: true });
  await sheet.getByLabel('Your answer').fill('10,5');
  await sheet.getByRole('button', { name: 'Send answers' }).click();
  await expect(sheet.locator('[data-quiz-score]')).toHaveText(
    /50%: not passed\. 60% is needed\. People don’t see/
  );
  await expect(sheet.locator('[data-mark="true"]')).toHaveCount(1);
  await expect(sheet).not.toContainText('Right answer:');
  await expectNoA11yViolations(page, '#quiz-preview');
  await sheet.getByRole('button', { name: 'Start again' }).click();
  await sheet.getByRole('radio', { name: 'Wheat' }).check({ force: true });
  await sheet.getByLabel('Your answer').fill('9');
  await sheet.getByRole('button', { name: 'Send answers' }).click();
  await expect(sheet.locator('[data-quiz-score]')).toHaveText('100%: passed');

  await page.reload();
  await expect(first.getByLabel('Answer 2 is right')).toBeChecked();
  await expect(second.getByLabel('How far off may it be?')).toHaveValue('1');
});

test('an assignment: what to do, what to send, who looks', async ({
  page,
  request,
}, testInfo) => {
  const id = await teachingPage(page, request, newCreator());
  await makeCourse(page, id, 'Bread');
  await openNew(page, 'Bake one', 'Assignment');
  await textBox(page).click();
  await page.keyboard.type('Bake a loaf and send a picture of the crumb.');
  await page.getByRole('checkbox', { name: 'Words' }).uncheck({ force: true });
  await page.getByRole('radio', { name: /^Yes\./ }).check({ force: true });
  await lessonSaved(page);
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'assignment');
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Words' })).not.toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: 'A link to their work' })
  ).toBeChecked();
  await expect(page.getByRole('radio', { name: /^Yes\./ })).toBeChecked();
});

test('publish, change it, publish again, and put the first one back', async ({
  page,
  request,
}, testInfo) => {
  const id = await teachingPage(page, request, newCreator());
  const course = await makeCourse(page, id, 'Bread');
  const publish = `${coursesOf(id)}/${course}/publish`;
  const lesson = await openNew(page, 'Welcome');
  await textBox(page).click();
  await page.keyboard.type('The first words.');
  // Straight on, without waiting for "Saved".
  await page.locator('[data-course-tab="publish"]').click();
  await expect(page.locator('[data-changes]')).toContainText(
    '1 lesson will be there for learners.'
  );
  await expect(page.locator('[data-stops]')).toHaveCount(0);
  await page.locator('[data-publish-go]').click();
  await expect(page.locator('[data-published]')).toContainText(
    'Your course is published'
  );
  await expect(page.locator('[data-publish-go]')).toHaveCount(0);

  await page.goto(lesson);
  await textBox(page).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Other words.');
  await page.getByLabel('Name', { exact: true }).fill('Hello');
  await lessonSaved(page);
  await page.goto(publish);
  await expect(page.locator('[data-change="inside title"]')).toContainText(
    'It was called “Welcome”'
  );
  await page.getByLabel(/^What’s new/).fill('A better start');
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'publish');
  await page.locator('[data-publish-go]').click();
  await expect(page.locator('[data-published]')).toContainText('It’s live');

  await page.goto(lesson);
  await page.locator('[data-versions-open]').click();
  const sheet = page.getByRole('dialog', { name: 'What learners had before' });
  await expect(sheet.locator('[data-version]')).toHaveCount(2);
  const old = sheet.locator('[data-version="1"]');
  await old.getByRole('button', { name: 'Look', exact: true }).click();
  await expect(old.locator('[data-version-inside]')).toContainText(
    'The first words.'
  );
  await expectNoA11yViolations(page, '#lesson-versions');
  await old.locator('[data-version-back]').click();
  await expect(sheet).toBeHidden();
  await expect(textBox(page)).toHaveText('The first words.');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Welcome');
  await lessonSaved(page);
});

test('two people: one lesson, and two presses of Publish', async ({
  page,
  request,
  browser,
}) => {
  const [owner, editor] = [newCreator(), newCreator()];
  const id = await teachingPage(page, request, owner, { [editor]: 'editor' });
  const course = await makeCourse(page, id, 'Shared bread');
  const lesson = await openNew(page, 'Welcome');
  await textBox(page).click();
  await page.keyboard.type('From the owner.');
  await lessonSaved(page);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, editor);
  await other.goto(lesson);
  await expect(textBox(other)).toHaveText('From the owner.');

  // Different parts: both stay, and the later one sees both.
  await addPart(page, 'checklist');
  await page.getByLabel('Line 1').fill('A tin');
  await lessonSaved(page);
  await other.getByLabel('Name', { exact: true }).fill('Hello');
  await lessonSaved(other);
  expect(await partsOf(other)).toEqual(['text', 'checklist']);
  // The same part: the later one chooses.
  await textBox(other).click();
  await other.keyboard.press('ControlOrMeta+a');
  await other.keyboard.type('From the editor.');
  await lessonSaved(other);
  await textBox(page).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Mine.');
  await expect(page.locator('[data-clash]')).toContainText('Text, part 1');
  await expectNoA11yViolations(page);
  await page.locator('[data-take-theirs]').click();
  await expect(textBox(page)).toHaveText('From the editor.');
  await lessonSaved(page);

  const publish = `${coursesOf(id)}/${course}/publish`;
  await page.goto(publish);
  await other.goto(publish);
  await expect(page.locator('[data-publish-go]')).toBeEnabled();
  await expect(other.locator('[data-publish-go]')).toBeEnabled();
  await page.locator('[data-publish-go]').click();
  await expect(page.locator('[data-published]')).toBeVisible();
  await other.locator('[data-publish-go]').click();
  await expect(other.locator('[data-publish-words]')).toContainText(
    'Someone else published a moment before you.'
  );
  await expect(other.locator('[data-nothing]')).toBeVisible();
  await other.context().close();
});

test('a viewer reads a lesson and what would change, and presses nothing', async ({
  page,
  request,
}) => {
  const [owner, viewer] = [newCreator(), newCreator()];
  const id = await teachingPage(page, request, owner, { [viewer]: 'viewer' });
  const course = await makeCourse(page, id, 'Bread');
  const lesson = await openNew(page, 'Welcome');
  await textBox(page).click();
  await page.keyboard.type('To read.');
  await lessonSaved(page);

  await signInAs(page, viewer);
  await page.goto(`${coursesOf(id)}/${course}`);
  await page.getByRole('link', { name: 'Welcome' }).click();
  await expect(page).toHaveURL(lesson);
  await expect(textBox(page)).toHaveText('To read.');
  await expect(textBox(page)).toHaveAttribute('contenteditable', 'false');
  for (const gone of [
    '[data-handle]',
    '[data-add-quick]',
    '[data-add-more]',
    '[data-text-box]',
  ])
    await expect(page.locator(gone)).toHaveCount(0);
  await expectNoA11yViolations(page);
  await page.goto(`${coursesOf(id)}/${course}/publish`);
  await expect(page.locator('[data-changes]')).toBeVisible();
  await expect(page.locator('[data-publish-go]')).toHaveCount(0);

  await signInAs(page, newCreator());
  await page.goto(lesson);
  await expect(page.locator('[data-lesson]')).toHaveCount(0);
});
