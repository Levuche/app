import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';

// A creator's own policies (#10): linked or written, in Settings, against the stand-in Buildbase server
// and a local D1 database: skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';
const MOCK = 'http://localhost:3101';

const newCreator = () => `e2e-${randomUUID()}`;
const newHandle = () => `t-${randomUUID().slice(0, 8)}`;

async function signInAs(page: Page, session: string) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: COOKIE, value: session, url: APP }]);
}

async function makeSite(page: Page, name: string, handle = newHandle()) {
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  // A new page opens on its design (#18); these tests start from Home.
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, ''));
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  return page.url().split('/sites/')[1];
}

// The Your policies row in Settings, which says what it's set to.
const policies = (page: Page) =>
  page.locator('[data-setting-row="policies"] summary');

// One policy's card in that row: its form, named for the policy.
const card = (page: Page, name: string) =>
  page.getByRole('form', { name, exact: true });
const LINK_BOX = 'Have one already? Link to it';

/** Opens Your policies and links `name` to `href`. */
async function linkPolicy(page: Page, id: string, name: string, href: string) {
  await page.goto(`/sites/${id}/settings?open=policies#policies`);
  const form = card(page, name);
  await form.getByLabel(LINK_BOX).fill(href);
  await form.getByRole('button', { name: 'Use my link' }).click();
  await expect(form.getByRole('status')).toHaveText(/^Saved\./);
}

test('a creator links the policies they have, and fixes a link that isn’t https', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Fine print');

  await page.goto(`/sites/${id}/settings`);
  await expect(policies(page)).toContainText('None yet');
  await policies(page).click();
  // Each of the four is there, with the choice right on it.
  for (const name of [
    'Privacy policy',
    'Terms',
    'Refund policy',
    'Legal notice',
  ]) {
    const form = card(page, name);
    await expect(form.getByLabel(LINK_BOX)).toBeVisible();
    await expect(
      form.getByRole('button', { name: 'Use my link' })
    ).toBeVisible();
    await expect(
      form.getByRole('button', { name: 'Write one here' })
    ).toBeVisible();
  }
  await expect(page.locator('[data-policy="privacy"]')).toContainText(
    'Not added yet.'
  );
  await expectNoA11yViolations(page);

  // Nothing is saved while the link needs fixing, and what was typed stays.
  const privacy = card(page, 'Privacy policy');
  const box = privacy.getByLabel(LINK_BOX);
  await box.fill('http://fine.example/privacy');
  await privacy.getByRole('button', { name: 'Use my link' }).click();
  await expect(privacy.getByRole('alert')).toHaveText(
    'Nothing changed. Fix what’s marked.'
  );
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await expect(privacy.locator('[data-policy-error="href"]')).toContainText(
    'starting with https://'
  );
  await expect(box).toHaveValue('http://fine.example/privacy');
  await expectNoA11yViolations(page);

  // An empty box says to paste a link or write one.
  await box.fill('');
  await privacy.getByRole('button', { name: 'Use my link' }).click();
  await expect(privacy.locator('[data-policy-error="href"]')).toContainText(
    'Write one here'
  );

  // An address typed without https:// is read as one that starts with it.
  await box.fill('fine.example/privacy');
  await privacy.getByRole('button', { name: 'Use my link' }).click();
  await expect(privacy.getByRole('status')).toHaveText(
    'Saved. Your page shows this link once you publish.'
  );

  // A second card saves on its own, and keeps the first.
  await linkPolicy(page, id, 'Terms', 'https://fine.example/terms');
  await page.goto(`/sites/${id}/settings`);
  await expect(policies(page)).toContainText('Privacy policy and Terms');

  // A saved link stays in its box, to change or remove.
  await policies(page).click();
  const terms = card(page, 'Terms');
  await expect(terms.getByLabel('Links to yours at')).toHaveValue(
    'https://fine.example/terms'
  );
  await terms.getByRole('button', { name: 'Remove link' }).click();
  await expect(terms.getByRole('status')).toHaveText(/^Link removed\./);
  await page.goto(`/sites/${id}/settings`);
  await expect(policies(page)).toContainText('Privacy policy');
  await expect(policies(page)).not.toContainText('Terms');

  // The old address of the links still lands here.
  await page.goto(`/sites/${id}/policies`);
  await expect(page).toHaveURL(/\/settings\?open=policies#policies$/);
  await expect(
    card(page, 'Privacy policy').getByLabel('Links to yours at')
  ).toHaveValue('https://fine.example/privacy');
});

test('another page of the creator’s own is linked or written, right in Settings', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Other pages');
  await page.goto(`/sites/${id}/settings?open=policies#policies`);

  // A title first: neither choice works without one.
  const add = card(page, 'Add another page');
  await add.getByLabel(LINK_BOX).fill('https://other.example/shipping');
  await add.getByRole('button', { name: 'Use my link' }).click();
  await expect(add.locator('[data-policy-error="title"]')).toContainText(
    'Give this page a title'
  );
  await add.getByLabel('Title').fill('Shipping');
  await add.getByRole('button', { name: 'Use my link' }).click();
  await expect(add.getByRole('status')).toHaveText(/^Saved\./);

  // It shows as a card of its own, to rename, change or remove.
  const shipping = card(page, 'Shipping');
  await expect(shipping.getByLabel('Links to yours at')).toHaveValue(
    'https://other.example/shipping'
  );
  await shipping.getByLabel('Title').fill('Shipping and returns');
  await shipping.getByRole('button', { name: 'Save link' }).click();
  // The card takes its new title.
  await expect(
    card(page, 'Shipping and returns').getByRole('status')
  ).toHaveText(/^Saved\./);
  await expectNoA11yViolations(page);

  // Or write one here: it opens in the editor with the title typed.
  await page.goto(`/sites/${id}/settings?open=policies#policies`);
  await card(page, 'Add another page').getByLabel('Title').fill('House rules');
  await card(page, 'Add another page')
    .getByRole('button', { name: 'Write one here' })
    .click();
  await expect(page).toHaveURL(/\/policies\/[^/?]+\?done=created$/);
  await expect(
    page.getByRole('heading', { name: 'House rules', level: 1 })
  ).toBeVisible();
  await expect(
    page.getByRole('form', { name: 'Your policy' }).getByLabel('Address')
  ).toHaveValue('house-rules');
  await page.getByRole('link', { name: 'Back to Settings' }).click();
  await expect(policies(page)).toContainText('Shipping and returns');
  await expect(policies(page)).toContainText('House rules');
  await expect(page.locator('[data-policy-pages] > li')).toHaveCount(2);
  await expect(
    page
      .locator('[data-policy-pages]')
      .getByText('Draft, not on your page yet.')
  ).toBeVisible();

  // The preview's foot carries the linked page, after the four kinds.
  await linkPolicy(page, id, 'Terms', 'https://other.example/terms');
  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Make a link for a day' }).click();
  const url =
    (await page
      .getByRole('link', { name: /\/preview\// })
      .getAttribute('href')) ?? '';
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  const own = visitor
    .locator('[data-block="creator-footer"]')
    .getByRole('navigation', { name: 'Site policies' });
  await expect(own.getByRole('link')).toHaveText([
    'Terms',
    'House rules',
    'Shipping and returns',
  ]);
  await expect(
    own.getByRole('link', { name: 'Shipping and returns' })
    // As on the live page, which tags links out (#7).
  ).toHaveAttribute('href', /^https:\/\/other\.example\/shipping(\?|$)/);

  // Removing the link takes its card away.
  await page.goto(`/sites/${id}/settings?open=policies#policies`);
  await card(page, 'Shipping and returns')
    .getByRole('button', { name: 'Remove link' })
    .click();
  await expect(card(page, 'Shipping and returns')).toHaveCount(0);
});

test('the page’s foot lists the creator’s policies first, then Levuche’s', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Footnotes');
  await linkPolicy(page, id, 'Legal notice', 'https://foot.example/imprint');
  await linkPolicy(page, id, 'Privacy policy', 'https://foot.example/privacy');
  await linkPolicy(page, id, 'Refund policy', 'https://foot.example/refunds');

  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Make a link for a day' }).click();
  const url =
    (await page
      .getByRole('link', { name: /\/preview\// })
      .getAttribute('href')) ?? '';

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  const footer = visitor.locator('[data-block="creator-footer"]');
  await expect(footer).toBeVisible();

  // The creator's own, in a fixed order, whatever order they were typed in.
  const own = footer.getByRole('navigation', { name: 'Site policies' });
  await expect(own.getByRole('link')).toHaveText([
    'Privacy policy',
    'Refund policy',
    'Legal notice',
  ]);
  await expect(
    own.getByRole('link', { name: 'Privacy policy' })
  ).toHaveAttribute('href', /^https:\/\/foot\.example\/privacy(\?|$)/);

  // Then Levuche's, in small print beside the credit line: on the
  // Worker's website (WEBSITE_URL, levuche.com for the local Worker), as
  // on the live page.
  for (const [name, path] of [
    ['Made with Levuche', '/'],
    ['Levuche Terms', '/terms'],
    ['Levuche Privacy', '/privacy'],
    ['Cookie policy', '/cookies'],
  ])
    await expect(
      footer.getByRole('link', { name, exact: true })
    ).toHaveAttribute(
      'href',
      new RegExp(
        `^https://(dev\\.)?levuche\\.com${path === '/' ? '/?' : path}(\\?|$)`
      )
    );
  const names = await footer.getByRole('link').allTextContents();
  expect(names.indexOf('Legal notice')).toBeLessThan(
    names.indexOf('Levuche Terms')
  );

  // Nothing scrolls sideways, and the foot passes the accessibility checks.
  expect(
    await visitor.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  await expectNoA11yViolations(visitor);
});

test('a form and a newsletter sign-up link the creator’s Privacy policy, else Levuche’s', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Ask me');
  // A Contact form and a newsletter sign-up on the home page.
  const [home] = d1<{ pageId: string }>(
    `SELECT p.id AS pageId FROM sites s JOIN pages p ON p.site_id = s.id
     WHERE s.workspace_id = '${id}' AND p.path = '' LIMIT 1`
  );
  expect(home).toBeTruthy();
  const block = `b-${id.slice(-8)}`;
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position) VALUES
       ('${block}-c', '${home.pageId}', 'contact-form', '{}', 98),
       ('${block}-n', '${home.pageId}', 'newsletter-band', '{"title":"My letter"}', 99);`
  );

  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Make a link for a day' }).click();
  const url =
    (await page
      .getByRole('link', { name: /\/preview\// })
      .getAttribute('href')) ?? '';
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  const notes = visitor.locator('[data-legal-note="form"]');
  // With no Privacy policy of the creator's, each form says who gets the
  // answers and links Levuche's (#662).
  await expect(visitor.locator('[data-block="creator-footer"]')).toBeVisible();
  await expect(notes).toHaveCount(2);
  for (const note of await notes.all()) {
    await expect(note).toHaveText(
      'Your answers go to the person who runs this page. How Levuche handles them: Levuche Privacy'
    );
    await expect(
      note.getByRole('link', { name: 'Levuche Privacy' })
    ).toHaveAttribute('href', /^https:\/\/(dev\.)?levuche\.com\/privacy$/);
  }

  await linkPolicy(page, id, 'Privacy policy', 'https://ask.example/privacy');
  await visitor.reload();
  await expect(notes).toHaveCount(2);
  for (const note of await notes.all()) {
    await expect(note).toHaveText('How your details are used: Privacy policy');
    await expect(
      note.getByRole('link', { name: 'Privacy policy' })
    ).toHaveAttribute('href', 'https://ask.example/privacy');
  }
  await expectNoA11yViolations(visitor);
});

test('Publish reminds a page that shows prices of a Refund policy and a Legal notice, and never stops it (#664)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Priced');
  const reminder = page.locator('[data-price-reminder]');
  await page.goto(`/sites/${id}/publish`);
  // A new page's own two fixes: its links and its social accounts.
  const fixes = page.locator('[data-needs-fix]');
  await expect(fixes).toHaveCount(2);
  await expect(reminder).toHaveCount(0);

  const [home] = d1<{ pageId: string }>(
    `SELECT p.id AS pageId FROM sites s JOIN pages p ON p.site_id = s.id
     WHERE s.workspace_id = '${id}' AND p.path = '' LIMIT 1`
  );
  expect(home).toBeTruthy();
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position) VALUES
       ('b-${id.slice(-8)}-p', '${home.pageId}', 'booking-card',
        '{"title":"One hour","price":"$40","href":"https://cal.example/hour"}', 98);`
  );
  await page.reload();
  await expect(reminder).toHaveAttribute('data-price-reminder', 'both');
  await expect(reminder).toContainText('Add a Refund policy');
  // A reminder, not a fix: the list of what holds a publish back is the same.
  await expect(fixes).toHaveCount(2);
  await expectNoA11yViolations(page);

  await linkPolicy(page, id, 'Refund policy', 'https://ask.example/refunds');
  await page.goto(`/sites/${id}/publish`);
  await expect(reminder).toHaveAttribute('data-price-reminder', 'notice');
  await linkPolicy(page, id, 'Legal notice', 'https://ask.example/notice');
  await page.goto(`/sites/${id}/publish`);
  await expect(page.locator('#publish-now')).toBeVisible();
  await expect(reminder).toHaveCount(0);
});

test('a page in Hindi has its built-in words in Hindi, in the editor and on its private link (#1335)', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'desktop',
    'the design panel and the page side by side'
  );
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Asha');
  const [home] = d1<{ pageId: string }>(
    `SELECT p.id AS pageId FROM sites s JOIN pages p ON p.site_id = s.id
     WHERE s.workspace_id = '${id}' AND p.path = '' LIMIT 1`
  );
  expect(home).toBeTruthy();
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position) VALUES
       ('b-${id.slice(-8)}-w', '${home.pageId}', 'contact-form', '{}', 98);`
  );

  await page.goto(`/sites/${id}/edit?tab=design`);
  const drawn = page.locator('[data-preview-page] [data-block="contact-form"]');
  await expect(drawn).toContainText('Send message');
  await page.getByLabel('Page language').selectOption('hi');
  await expect(drawn).toContainText('संदेश भेजें');
  await expect(page.locator('[data-save]')).toHaveText('Saved');

  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Make a link for a day' }).click();
  const url =
    (await page
      .getByRole('link', { name: /\/preview\// })
      .getAttribute('href')) ?? '';
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  await expect(visitor.locator('[data-block="contact-form"]')).toContainText(
    'संदेश भेजें'
  );
  await expect(visitor.locator('[data-legal-note="form"]')).toHaveText(
    'आपके जवाब इस पेज को चलाने वाले व्यक्ति को मिलते हैं। Levuche उन्हें कैसे संभालता है: Levuche की गोपनीयता'
  );
  await expect(visitor.locator('[data-block="creator-footer"]')).toContainText(
    'Levuche से बनाया गया'
  );
  await expectNoA11yViolations(visitor);
});

test('a creator’s own footer shows small links, a copyright line and credits on every page', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Own foot');
  await linkPolicy(page, id, 'Privacy policy', 'https://foot.example/privacy');

  await page.goto(`/sites/${id}/settings?open=footer#footer`);
  const form = page.locator('[data-footer-settings]');
  await form.getByRole('button', { name: 'Add link' }).click();
  await form.getByLabel('Words').fill('All guides');
  await form.getByLabel('Address').fill('/guides');
  await form.getByLabel('Copyright line').fill('© {year} Own Foot');
  await form.getByLabel('Credits').fill('Photos by Ana');
  await form.getByRole('radio', { name: /^In the middle/ }).click();
  await form.getByRole('button', { name: 'Save footer' }).click();
  await expect(form.locator('[data-footer-status]')).toHaveText(
    'Saved. Every page shows it once you publish.'
  );

  // A link the page can't open is named, not dropped: the box says so once
  // it's left, and saving names it too.
  await form.getByLabel('Address').fill('javascript:alert(1)');
  await form.getByLabel('Address').blur();
  await expect(form).toContainText('That isn’t a full link');
  await form.getByRole('button', { name: 'Save footer' }).click();
  await expect(form).toContainText('Use a full address');
  await form.getByLabel('Address').fill('/guides');

  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Make a link for a day' }).click();
  const url =
    (await page
      .getByRole('link', { name: /\/preview\// })
      .getAttribute('href')) ?? '';

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  const footer = visitor.locator('[data-block="creator-footer"]');
  const menu = footer.getByRole('navigation', { name: 'Site links' });
  // A page of the site's own starts where the preview link's pages do.
  await expect(menu.getByRole('link', { name: 'All guides' })).toHaveAttribute(
    'href',
    `${url.replace(/\/$/, '')}/guides`
  );
  await expect(
    footer.getByText(`© ${new Date().getUTCFullYear()} Own Foot`)
  ).toBeVisible();
  await expect(footer.getByText('Photos by Ana')).toBeVisible();
  await expect(menu).toHaveCSS('justify-content', 'center');
  // The policies and Levuche's links are still there.
  await expect(
    footer.getByRole('navigation', { name: 'Site policies' }).getByRole('link')
  ).toHaveText(['Privacy policy']);
  await expect(
    footer.getByRole('link', { name: 'Levuche Terms', exact: true })
  ).toBeVisible();
  await expectNoA11yViolations(visitor);
});

test('a page with no policies of its own still carries Levuche’s', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Bare foot');
  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Make a link for a day' }).click();
  const url =
    (await page
      .getByRole('link', { name: /\/preview\// })
      .getAttribute('href')) ?? '';

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  const footer = visitor.locator('[data-block="creator-footer"]');
  await expect(
    footer.getByRole('navigation', { name: 'Site policies' }).getByRole('link')
  ).toHaveCount(0);
  await expect(
    footer.getByRole('link', { name: 'Levuche Terms', exact: true })
  ).toBeVisible();
  await expect(
    footer.getByRole('link', { name: 'Cookie policy', exact: true })
  ).toBeVisible();
});

test('a viewer sees the policies but cannot change them', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Look only');
  await linkPolicy(page, id, 'Terms', 'https://look.example/terms');

  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);
  await signInAs(page, viewer);
  await page.goto(`/sites/${id}/settings`);
  await expect(policies(page)).toContainText('Terms');
  await policies(page).click();
  await expect(
    page.getByText('You can look at this page, but not change it.')
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'https://look.example/terms' })
  ).toBeVisible();
  await expect(page.locator('[data-policy="privacy"]')).toContainText(
    'Not added yet.'
  );
  await expect(
    page.locator('[data-setting-row="policies"]').getByRole('form')
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /Use my link|Write one here/ })
  ).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test('a creator writes a policy, publishes a version and starts the next', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Written down');

  // A linked Privacy policy first: writing one here replaces it.
  await linkPolicy(page, id, 'Privacy policy', 'https://mine.example/privacy');
  await card(page, 'Privacy policy')
    .getByRole('button', { name: 'Write one here instead' })
    .click();

  // It starts as a draft with headings and hints, never legal wording.
  await expect(page).toHaveURL(/\/policies\/[^/?]+\?done=created$/);
  await expect(
    page.getByRole('heading', { name: 'Privacy policy', level: 1 })
  ).toBeVisible();
  await expect(
    page.getByText('This is a starting point, not legal advice.')
  ).toBeVisible();
  const form = page.getByRole('form', { name: 'Your policy' });
  await expect(form.getByLabel('Address')).toHaveValue('privacy');
  const text = form.getByLabel('Text', { exact: true });
  await expect(text).toHaveValue(/^## Who runs this page\n/);
  await expectNoA11yViolations(page);

  // The buttons type the format's marks, and the draft saves by itself.
  await text.evaluate((box: HTMLTextAreaElement) => {
    box.focus();
    box.setSelectionRange(3, 7);
  });
  await form.getByRole('button', { name: 'Bold' }).click();
  await expect(text).toHaveValue(/^## \*\*Who\*\* runs this page\n/);
  await expect(form.getByRole('status')).toHaveText('Saved');
  // Saving leaves what was typed in the box.
  await expect(text).toHaveValue(/^## \*\*Who\*\* runs this page\n/);

  // An address it can't have isn't saved, and says why.
  await form.getByLabel('Address').fill('Not OK!');
  await form.getByRole('button', { name: 'Save draft' }).click();
  await expect(form.getByRole('alert')).toHaveText(
    'Not saved yet. Fix what’s marked.'
  );
  await expect(form.locator('[data-policy-error="slug"]')).toContainText(
    'small letters'
  );
  await form.getByLabel('Address').fill('my-privacy');

  // The starting hints never go out as the policy (#517): publishing
  // saves, and names each heading still to write.
  await form.getByRole('button', { name: 'Publish this version' }).click();
  await page
    .getByRole('dialog', { name: 'Publish version 1?' })
    .getByRole('button', { name: 'Publish version 1' })
    .click();
  await expect(form.getByRole('alert')).toHaveText(
    'Saved, not published yet. Fix what’s marked.'
  );
  await expect(form.locator('[data-policy-error="body"]')).toContainText(
    'Still to write: “Who runs this page”, “What I collect”'
  );
  await text.fill(
    '## **Who** runs this page\nSam Lee. Write to sam@example.com.\n\n## What I collect\nYour email address, when you sign up.'
  );

  // Publishing asks for a note, then freezes it as version 1.
  await form.getByRole('button', { name: 'Publish this version' }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish version 1?' });
  await expect(dialog).toBeVisible();
  await expectNoA11yViolations(page);
  await dialog.getByLabel('What changed (optional)').fill('First go');
  await dialog.getByRole('button', { name: 'Publish version 1' }).click();
  await expect(page).toHaveURL(/\?done=published$/);
  await expect(
    page.getByRole('heading', { name: 'Version 1', level: 2 })
  ).toBeVisible();
  await expect(page.locator('[data-policy-text]')).toContainText(
    '## **Who** runs this page'
  );
  await expect(page.getByText(/by you: First go/).first()).toBeVisible();
  await expect(page.getByRole('form', { name: 'Your policy' })).toHaveCount(0);

  // A new version starts from it, and can be thrown away again.
  await page.getByRole('button', { name: 'Start a new version' }).click();
  await expect(page).toHaveURL(/\?done=started$/);
  await expect(form.getByLabel('Text', { exact: true })).toHaveValue(
    /^## \*\*Who\*\*/
  );
  await expect(
    form.getByRole('button', { name: 'Publish this version' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Throw away this draft' }).click();
  await expect(page).toHaveURL(/\?done=discarded$/);
  await expect(
    page.getByRole('heading', { name: 'Version 1', level: 2 })
  ).toBeVisible();

  // Settings shows it on its card, with where it stands, and the earlier
  // link the page shows until this one is on it.
  await page.goto(`/sites/${id}/settings`);
  await expect(policies(page)).toContainText('Privacy policy');
  await policies(page).click();
  const privacy = page.locator('[data-policy="privacy"]');
  await expect(privacy).toContainText('Written here');
  await expect(privacy).toContainText('.levuche.page/my-privacy');
  await expect(privacy.locator('[data-policy-state]')).toHaveText(
    'Version 1 is published, not on your page yet. Until it is, your page shows your link instead.'
  );
  await expect(
    privacy.getByRole('link', { name: 'Open Privacy policy' })
  ).toBeVisible();
  // A written one offers no link box and no second Write.
  await expect(privacy.getByLabel(LINK_BOX)).toHaveCount(0);
  await expectNoA11yViolations(page);
  await card(page, 'Privacy policy')
    .getByRole('button', { name: 'Remove the earlier link' })
    .click();
  await expect(card(page, 'Privacy policy').getByRole('status')).toHaveText(
    /^Link removed\./
  );
  await expect(privacy.locator('[data-policy-state]')).toHaveText(
    'Version 1 is published, not on your page yet.'
  );

  // Another page is written the same way.
  const add = card(page, 'Add another page');
  await add.getByLabel('Title').fill('Shipping and returns');
  await add.getByRole('button', { name: 'Write one here' }).click();
  await expect(page).toHaveURL(/\?done=created$/);
  await expect(
    page.getByRole('form', { name: 'Your policy' }).getByLabel('Address')
  ).toHaveValue('shipping-and-returns');

  // Removing it takes it off the list.
  await page
    .getByRole('button', { name: 'Remove Shipping and returns' })
    .click();
  await expect(page).toHaveURL(/\/settings\?open=policies&done=policy-removed/);
  await expect(page.getByText('The policy is removed.')).toBeVisible();
  await expect(page.locator('[data-policy-pages]')).toHaveCount(0);

  // Home's first steps count a written policy as well as a link.
  await page.goto(`/sites/${id}`);
  await expect(
    page
      .getByRole('region', { name: 'Get your page out' })
      .getByText('Write or link your policies, done')
  ).toBeVisible();
});

test('a viewer reads a written policy but cannot change it', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Read only policy');
  await page.goto(`/sites/${id}/settings?open=policies#policies`);
  await card(page, 'Terms')
    .getByRole('button', { name: 'Write one here' })
    .click();
  await expect(page).toHaveURL(/\?done=created$/);
  const policy = page.url().split('?')[0];

  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);
  await signInAs(page, viewer);
  await page.goto(policy);
  await expect(
    page.getByRole('heading', { name: 'Draft', level: 2 })
  ).toBeVisible();
  await expect(page.locator('[data-policy-text]')).toContainText(
    '## What I sell'
  );
  await expect(page.getByRole('form', { name: 'Your policy' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Remove/ })).toHaveCount(0);
  await page.goto(`/sites/${id}/settings?open=policies`);
  await expect(page.locator('[data-policy="terms"]')).toContainText(
    'Draft, not on your page yet.'
  );
  await expect(
    page.getByRole('button', { name: /Write one here/ })
  ).toHaveCount(0);
});

/** Takes the empty social icons and links off, so the page can publish. */
async function removeEmptyBlocks(page: Page, id: string) {
  await page.goto(`/sites/${id}/edit`);
  for (const name of ['Social icons', 'Links']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${name}` }).click();
    await expect(page.locator('[data-save]')).toHaveText('Saved');
  }
}

/** Marks the site bought (#19) in the stand-in Buildbase, without paying. */
async function markPaid(request: APIRequestContext, id: string) {
  const paid = await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id },
  });
  expect(paid.ok()).toBe(true);
}

/** Writes a policy of `kind` here, and publishes its first version if asked. */
async function newPolicy(page: Page, id: string, kind: string, publish = true) {
  await page.goto(`/sites/${id}/settings?open=policies#policies`);
  await card(page, kind)
    .getByRole('button', { name: 'Write one here' })
    .click();
  await expect(page).toHaveURL(/\?done=created$/);
  const address = page.url().split('?')[0];
  if (publish) {
    // The creator's own words in place of the starting hints (#517).
    await page
      .getByLabel('Text', { exact: true })
      .fill(`## About this ${kind.toLowerCase()}\nWritten for the test.`);
    await page.getByRole('button', { name: 'Publish this version' }).click();
    await page
      .getByRole('dialog', { name: 'Publish version 1?' })
      .getByRole('button', { name: 'Publish version 1' })
      .click();
    await expect(page).toHaveURL(/\?done=published$/);
  }
  return address;
}

test('a page publish takes the ticked policies, and one can go on the live page now', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Pinned policies');
  const terms = await newPolicy(page, id, 'Terms');
  await newPolicy(page, id, 'Refund policy', false);
  await removeEmptyBlocks(page, id);
  await markPaid(request, id);

  // Publish lists each policy at its newest version, ticked; a draft can't go.
  await page.goto(`/sites/${id}/publish`);
  const pins = page.locator('[data-policy-pins]');
  await expect(
    pins.getByRole('checkbox', { name: /^Terms, version 1/ })
  ).toBeChecked();
  await expect(pins.locator('[data-policy-draft]')).toContainText(
    'Refund policy: not included, publish it first.'
  );
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.waitForURL(/[?&]done=published-1/);

  // With the page live, a new version can go on it now, or wait.
  await page.goto(terms);
  await expect(page.getByText('Your live page shows version 1.')).toBeVisible();
  await page.getByRole('button', { name: 'Start a new version' }).click();
  await expect(page).toHaveURL(/\?done=started$/);
  await page.getByRole('button', { name: 'Publish this version' }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish version 2?' });
  await expect(
    dialog.getByRole('button', { name: 'Put it on my live page now' })
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await dialog
    .getByRole('button', { name: 'Wait for my next page publish' })
    .click();
  await expect(page).toHaveURL(/\?done=published$/);
  await expect(page.getByText('Your live page shows version 1.')).toBeVisible();
  await page
    .getByRole('button', { name: 'Put it on my live page now' })
    .click();
  await expect(page).toHaveURL(/\?done=on-page-now$/);
  await expect(page.getByText('Your live page shows version 2.')).toBeVisible();

  // Each page version keeps the policies it showed.
  await page.goto(`/sites/${id}/settings?open=versions#versions`);
  await expect(
    page.locator('[data-version="2"] [data-version-policies]')
  ).toHaveText('Policies: Terms, version 2');
  await expect(
    page.locator('[data-version="1"] [data-version-policies]')
  ).toHaveText('Policies: Terms, version 1');

  // Taking it off the live page now leaves the next publish to put it back.
  await page.goto(terms);
  await page
    .getByRole('button', { name: 'Take it off my live page now' })
    .click();
  await expect(page).toHaveURL(/\?done=off-page-now$/);
  await expect(page.getByText('Not on your page yet.')).toBeVisible();
  await page.goto(`/sites/${id}/publish`);
  await expect(
    page.locator('[data-policy-pins]').getByRole('checkbox', {
      name: 'Terms, version 2 (new on your page)',
    })
  ).toBeChecked();
});

test('a preview link shows each written policy on its own page, drafts marked', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Rules of the house');

  // A Privacy policy, still a draft, and a link for Terms.
  await linkPolicy(page, id, 'Terms', 'https://house.example/terms');
  await linkPolicy(page, id, 'Privacy policy', 'https://house.example/privacy');
  await card(page, 'Privacy policy')
    .getByRole('button', { name: 'Write one here instead' })
    .click();
  await expect(page).toHaveURL(/\?done=created$/);

  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Make a link for a day' }).click();
  const url =
    (await page
      .getByRole('link', { name: /\/preview\// })
      .getAttribute('href')) ?? '';

  // The written Privacy policy takes the linked one's place in the foot.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  const own = visitor
    .locator('[data-block="creator-footer"]')
    .getByRole('navigation', { name: 'Site policies' });
  await expect(own.getByRole('link')).toHaveText(['Privacy policy', 'Terms']);
  const draftPath = new URL(url).pathname;
  await expect(
    own.getByRole('link', { name: 'Privacy policy' })
  ).toHaveAttribute('href', `${url}/privacy`);

  // Its page, at its full address under the link, which opens in a tab of
  // its own as on the live page: the draft note, the title, and the way
  // back.
  const [policyPage] = await Promise.all([
    visitor.context().waitForEvent('page'),
    own.getByRole('link', { name: 'Privacy policy' }).click(),
  ]);
  await expect(policyPage).toHaveURL(new RegExp(`${draftPath}/privacy$`));
  await expect(policyPage.locator('[data-policy-draft-note]')).toBeVisible();
  await expect(
    policyPage.getByRole('heading', { name: 'Privacy policy', level: 1 })
  ).toBeVisible();
  await expect(
    policyPage.getByRole('heading', { name: 'Who runs this page', level: 2 })
  ).toBeVisible();
  await expect(policyPage.locator('[data-preview-badge]')).toBeVisible();
  await expectNoA11yViolations(policyPage);
  await expect(
    policyPage.getByRole('link', { name: 'Back to Rules of the house' })
  ).toHaveAttribute('href', `${url}/`);

  // An address no policy has is not found.
  const missing = await visitor.goto(`${url}/no-such-policy`);
  expect(missing?.status()).toBe(404);
});
