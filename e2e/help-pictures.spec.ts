import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import {
  NO_SOURCE,
  pointBlobs,
  sourceOf,
  targetParts,
} from '../sites/src/stats';
import { d1 } from './database';
import {
  livePage,
  newCreator,
  newHandle,
  signInAs,
  teamPage,
} from './live-page';
import { accountButton } from './shell';

/*
 * The help guides' pictures (#37): one run through the main screens on a
 * computer, taking a picture of each at 1280 × 800 (PICTURE_SIZE in
 * src/lib/help.ts) into test-results/help-pictures/. CI keeps them as the
 * "help-pictures" artifact of the End-to-end tests job; to change a guide's
 * picture, take that file into public/guide-pictures/ under the same name.
 *
 * It checks nothing the other tests don't, so a screen that changes only
 * needs a new picture, not a fix here. Against the stand-in Buildbase
 * server only, and only on the desktop project.
 */
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);
test.use({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';
const MOCK = 'http://localhost:3101';
const OUT = join('test-results', 'help-pictures');
const LIVE_SITE = 'https://levuche.com';

async function picture(page: Page, name: string) {
  // Let late fonts and pictures settle, so the picture is the screen at rest.
  await page.waitForLoadState('networkidle');
  await page.screenshot({
    path: join(OUT, `${name}.png`),
    animations: 'disabled',
    caret: 'hide',
  });
}

/** Scrolls a part of the screen to near the top, so the picture shows it. */
async function toTop(page: Page, selector: string) {
  await page
    .locator(selector)
    .first()
    .evaluate((element) => {
      element.scrollIntoView({ block: 'start' });
      window.scrollBy(0, -24);
    });
}

/**
 * Rings a part of the screen in the brand colour, with a numbered badge when
 * a guide's steps refer to it, so the picture shows where to look or press
 * (docs style: website#216). One mark at a time; `unmark` takes it off.
 */
async function mark(page: Page, selector: string, badge?: number) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`Nothing to mark at ${selector}`);
  await page.evaluate(
    ({ box, badge }) => {
      document.querySelector('[data-guide-mark]')?.remove();
      const style = getComputedStyle(document.documentElement);
      const colour = style.getPropertyValue('--lv-primary').trim() || '#d9480f';
      const ring = document.createElement('div');
      ring.dataset.guideMark = '';
      const gap = 6;
      Object.assign(ring.style, {
        position: 'fixed',
        left: `${box.x - gap}px`,
        top: `${box.y - gap}px`,
        width: `${box.width + gap * 2}px`,
        height: `${box.height + gap * 2}px`,
        border: `3px solid ${colour}`,
        borderRadius: '12px',
        boxShadow: '0 0 0 4px rgb(255 255 255 / 0.7)',
        pointerEvents: 'none',
        zIndex: '2147483647',
      });
      if (badge) {
        const dot = document.createElement('span');
        dot.textContent = String(badge);
        Object.assign(dot.style, {
          position: 'absolute',
          left: '-14px',
          top: '-14px',
          width: '28px',
          height: '28px',
          borderRadius: '50%',
          background: colour,
          color: '#fff',
          font: '600 15px/28px system-ui, sans-serif',
          textAlign: 'center',
        });
        ring.append(dot);
      }
      document.body.append(ring);
    },
    { box, badge }
  );
}

const unmark = (page: Page) =>
  page.evaluate(() => document.querySelector('[data-guide-mark]')?.remove());

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

test('a picture of each main screen, for the guides', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pictures on a computer');
  test.setTimeout(120_000);
  await page
    .context()
    .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);
  // The example previews draw the stand-in server's plain pictures in the
  // tests; take the same files from levuche.com, so the guide shows them.
  await page.route(`${MOCK}/examples/**`, async (route) => {
    const url = route.request().url().replace(MOCK, LIVE_SITE);
    try {
      await route.fulfill({ response: await route.fetch({ url }) });
    } catch {
      await route.abort();
    }
  });

  // Starting from an example: the picker on Make a page, then the example
  // chosen (sites.md, "Start from an example").
  await page.goto('/new');
  // Each card's link covers the card; the drawn page beside it has inert
  // links of its own, so pick the card's link by its role (editor.spec.ts).
  const examples = page.locator('[data-example-list]').getByRole('link');
  await expect(examples.first()).toBeVisible();
  await toTop(page, '[data-example-picker]');
  await mark(page, '[data-example-list] li', 1);
  await picture(page, 'new-example-picker');
  await unmark(page);
  await examples.first().click();
  await expect(page.getByTestId('example-choice')).toBeVisible();
  await mark(page, '[data-testid="example-choice"]', 2);
  await picture(page, 'new-example-choice');
  await unmark(page);

  // Make two pages, as a new creator would: with one, the app opens it
  // straight away, and the list of pages has nothing to show.
  const makePage = async (name: string) => {
    await page.goto('/new');
    await page.getByLabel('Page name').fill(name);
    await page.getByLabel('Address').fill(`t-${randomUUID().slice(0, 8)}`);
    await page.getByRole('button', { name: 'Make the page' }).click();
    await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
    return page
      .url()
      .split('/sites/')[1]
      .replace(/\/edit\?tab=design&start=1$/, '');
  };
  const id = await makePage('Corner Bakery');
  await makePage('Weekend Market');

  await page.goto(`/sites/${id}/edit?tab=design`);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Design' })
  ).toBeVisible();
  await picture(page, 'design-tab');

  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Your pages' })
  ).toBeVisible();
  await picture(page, 'sites-your-pages');

  // The editor, with the starting sections; then only the profile, so the
  // page can be published.
  await page.goto(`/sites/${id}/edit`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edit your page' })
  ).toBeVisible();
  await picture(page, 'editing-editor');
  for (const section of ['Social icons', 'Links']) {
    await page.getByRole('button', { name: section, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${section}` }).click();
    await saved(page);
  }

  const paid = await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id },
  });
  expect(paid.ok()).toBe(true);
  await page.goto(`/sites/${id}/publish`);
  const publish = page.getByRole('button', { name: 'Publish', exact: true });
  await expect(publish).toBeVisible();
  await page.getByLabel('Note (optional)').fill('My first page');
  await picture(page, 'publishing-publish');
  await publish.click();
  await page.waitForURL(/[?&]done=/);

  await page.goto(`/sites/${id}/settings?open=versions`);
  await expect(page.locator('[data-version="1"]')).toContainText('Live');
  await toTop(page, '#versions');
  await picture(page, 'versions-list');

  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Make a link for a day' }).click();
  await expect(page.getByRole('link', { name: /\/preview\// })).toBeVisible();
  await toTop(page, '#private');
  await picture(page, 'preview-link-on');

  await page.goto(`/sites/${id}/settings?open=links`);
  await expect(
    page.getByRole('form', { name: 'New short link' })
  ).toBeVisible();
  await toTop(page, '[data-setting-row="links"]');
  await picture(page, 'short-links-new');

  await page.goto(`/sites/${id}/settings?open=policies`);
  await expect(
    page.getByRole('link', { name: 'Help: Your policies' })
  ).toBeVisible();
  await toTop(page, '[data-setting-row="policies"]');
  await picture(page, 'policies-cards');

  await page.goto('/agents');
  await expect(
    page.getByRole('heading', { level: 1, name: 'AI assistants' })
  ).toBeVisible();
  await picture(page, 'ai-agents-screen');

  // Discard changes (app#1061): a change since the live version, then the
  // part of Publish that offers to put the draft back (publishing.md).
  await page.goto(`/sites/${id}/edit`);
  await page.getByLabel(/^Name \(needed\)$/).fill('Corner Bakery and Café');
  await saved(page);
  await page.goto(`/sites/${id}/publish`);
  await expect(page.locator('[data-discard-changes]')).toBeVisible();
  // What changed (app#1062): the list above it, with Discard on its line.
  await toTop(page, '[data-what-changed]');
  await mark(page, '[data-what-changed] li button');
  await picture(page, 'publishing-what-changed');
  await unmark(page);
  await toTop(page, '[data-discard-changes]');
  await mark(page, '[data-discard-changes] > button');
  await picture(page, 'publishing-discard');
  await unmark(page);
});

test('pictures of the own-domain screens, for its guide', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pictures on a computer');
  test.setTimeout(120_000);
  // The stand-in Cloudflare and DNS (DOMAINS_STANDIN) answer the checks; a
  // made-up name keeps any real domain out of the guide.
  const host = 'www.yourname.com';
  const id = await teamPage(page, request, newCreator());
  await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } });

  // 1. The offer, with what changes and what stays (own-domain.md, "Add").
  await page.goto(`/sites/${id}/domain`);
  const add = page.getByRole('button', {
    name: /^Add your own domain, \S+ a year$/,
  });
  await expect(add).toBeVisible();
  await mark(page, '[data-domain-preview]', 1);
  await picture(page, 'domain-offer');
  await unmark(page);

  // 2. Paid: the domain typed in.
  await add.click();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/domain\\?done=paid`));
  const field = page.getByLabel('Domain', { exact: true });
  await field.fill(host);
  await mark(page, 'form:has(input[name="domain"])', 2);
  await picture(page, 'domain-type');
  await unmark(page);

  // 3. The two records to set at the domain's provider.
  await page.getByRole('button', { name: 'Add domain' }).click();
  await expect(page.locator('[data-record="cname"]')).toBeVisible();
  await toTop(page, ':is(h2, h3):text-is("www.yourname.com")');
  await mark(page, 'table:has([data-record="txt"])', 3);
  await picture(page, 'domain-records');
  await unmark(page);

  // 4. Checked and live, with the renewal date.
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.locator('[data-domain-state="live"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-domain-check][data-done]')).toHaveCount(3);
  await mark(page, '[data-domain-year]', 4);
  await picture(page, 'domain-live');
  await unmark(page);

  // 5. The year ended: the domain stays connected and forwards.
  await request.post(`${MOCK}/e2e/domain-ended`, { data: { workspaceId: id } });
  await page.goto(`/sites/${id}/domain`);
  await expect(page.locator('[data-domain-state="lapsed"]')).toBeVisible();
  await mark(page, 'button:has-text("Turn your domain back on")');
  await picture(page, 'domain-lapsed');
  await unmark(page);

  // Removed, so the next run can use the same made-up name.
  await page.getByText('Remove domain', { exact: true }).click();
  await page.getByRole('button', { name: `Remove ${host}` }).click();
  await expect(page.getByText(/^Domain removed\./)).toBeVisible();
});

const dayAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/** A view or a press, as the sites Worker writes it (stats.spec.ts). */
function statPoint(
  siteId: string,
  daysAgo: number,
  from: string | null,
  link?: { key: string; label: string; href: string }
) {
  const request = new Request('https://t.levuche.page/', {
    headers: {
      'User-Agent': 'Mozilla/5.0 (iPhone) Mobile',
      ...(from ? { Referer: from } : {}),
    },
  });
  return {
    // This moment, that many days ago: that day in every time zone (#689).
    timestamp: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    index1: siteId,
    dataset: 'levuche_page_stats_e2e',
    sampleInterval: 1,
    blobs: pointBlobs(
      link ? 'link' : 'view',
      request,
      { path: '' },
      {
        by: link ? 'ping' : 'get',
        source: link ? NO_SOURCE : sourceOf(request),
        link: link && {
          key: link.key,
          blockType: 'link-list',
          label: link.label,
          ...targetParts(link.href),
        },
      }
    ),
  };
}

test('pictures of Stats, Answers, Team and the account menu, for their guides', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pictures on a computer');
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Corner Bakery');
  const { siteId, pageId } = d1<{ siteId: string; pageId: string }>(
    `SELECT s.id AS siteId, p.id AS pageId FROM sites s
     JOIN pages p ON p.site_id = s.id WHERE s.workspace_id = '${id}' LIMIT 1`
  )[0];

  // Stats (stats.md): a week of made-up visits from a few places, and
  // presses on two links.
  const instagram = 'https://l.instagram.com/';
  const google = 'https://www.google.com/';
  const views = [
    ...[0, 0, 1, 1, 2, 3, 3, 4, 5, 6].map((ago) => [ago, instagram] as const),
    ...[0, 2, 4, 5].map((ago) => [ago, google] as const),
    ...[1, 3, 6].map((ago) => [ago, null] as const),
  ];
  const shop = {
    key: 'b1.0',
    label: 'Order a cake',
    href: 'https://shop.example/cakes',
  };
  const hours = {
    key: 'b1.1',
    label: 'Opening hours',
    href: 'https://example.com/hours',
  };
  const points = [
    ...views.map(([ago, from]) => statPoint(siteId, ago, from)),
    ...[0, 1, 1, 3, 5].map((ago) => statPoint(siteId, ago, null, shop)),
    ...[2, 4].map((ago) => statPoint(siteId, ago, null, hours)),
    ...[8, 9, 11].map((ago) => statPoint(siteId, ago, instagram)),
  ];
  expect(
    (await request.post(`${MOCK}/e2e/stats`, { data: { points } })).ok()
  ).toBe(true);
  await page.goto(`/sites/${id}/stats?range=7`);
  await expect(
    page.locator('[data-stats-top] [data-stat="views"] [data-value]')
  ).toHaveText(String(views.length));
  await picture(page, 'stats-top');

  // Answers (answers.md): a Contact form and a few made-up answers.
  const block = `b-${id.slice(-8)}`;
  const people = [
    ['Maya Chen', 'Can I order a birthday cake for Saturday?'],
    ['Leo Park', 'Do you have gluten-free bread?'],
    ['Ana Silva', 'What time do you open on Sundays?'],
    ['Tom Reid', 'Could you cater a lunch for 12 people?'],
  ];
  const rows = people.map(([name, message], n) => {
    const answers = JSON.stringify([
      { label: 'Name', type: 'text', key: 'name', value: name },
      {
        label: 'Email',
        type: 'email',
        key: 'email',
        value: `${name.split(' ')[0].toLowerCase()}@example.com`,
      },
      { label: 'Message', type: 'textarea', key: 'message', value: message },
    ]).replace(/'/g, "''");
    return `('${block}-${n}', '${siteId}', '', '${block}', 1, '${answers}', '${dayAgo(n)}T1${n}:20:00.000Z')`;
  });
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position)
       VALUES ('${block}', '${pageId}', 'contact-form', '{}', 99);
     INSERT INTO form_answers (id, site_id, page_path, block_id, version, answers, created_at)
       VALUES ${rows.join(',\n')};`
  );
  await page.goto(`/sites/${id}/answers`);
  await expect(page.getByText('Maya Chen').first()).toBeVisible();
  await picture(page, 'answers-list');

  // Team (team.md, "Invite someone"): the Team setting and its button.
  await page.goto(`/sites/${id}/settings?open=team`);
  const invite = page.locator('[data-site-setting="users"]');
  await expect(invite).toBeEnabled();
  await toTop(page, '[data-setting-row="team"]');
  await mark(page, '[data-site-setting="users"]', 1);
  await picture(page, 'team-invite');
  await unmark(page);

  // Notices (notifications.md): the summary emails someone gets.
  await page.goto(`/sites/${id}/settings?open=emails`);
  await expect(page.locator('[data-summary-emails]')).toBeVisible();
  await toTop(page, '[data-setting-row="emails"]');
  await mark(page, '[data-summary-emails] fieldset', 3);
  await picture(page, 'notifications-emails');
  await unmark(page);

  // Other apps (other-apps.md, "Add an app"): the box for an address.
  await page.goto(`/sites/${id}/other-apps`);
  const address = page.getByLabel('Address from the other app');
  await address.fill('https://hooks.example.com/catch/1');
  // The drawn box covers the real one, so press its words, as people do.
  await page
    .locator('[data-add-app]')
    .getByText('Someone signs up to your newsletter')
    .click();
  // The box with its label, so the ring doesn't cover the label.
  await mark(page, '[data-add-app] > div:has(> input[name="url"])', 3);
  await picture(page, 'other-apps-add');
  await unmark(page);

  // Signing in (signing-in.md): the account menu at the foot of the side
  // menu, open.
  await page.goto(`/sites/${id}`);
  await page.locator('[data-side-menu] [data-account-menu]').click();
  await expect(
    page.getByRole('button', { name: 'Security and devices' })
  ).toBeVisible();
  await picture(page, 'account-menu');
});

/** Presses a staff showcase action: its sheet asks for the page's address. */
async function confirmShowcase(page: Page, open: string, handle: string) {
  await page.evaluate(() => {
    for (const more of document.querySelectorAll<HTMLDetailsElement>(
      'details[data-row-more]'
    ))
      more.open = true;
  });
  await page
    .getByRole('button', { name: new RegExp(open) })
    .first()
    .click();
  const sheet = page.locator('dialog[open]');
  await sheet.locator('[data-confirm-input]').fill(handle);
  await sheet.locator('[data-confirm-button]').click();
}

/** A guest's page, ready to buy: the empty social icons and links taken off. */
async function readyToBuy(page: Page, id: string) {
  await page.goto(`${APP}/sites/${id}/edit`);
  for (const name of ['Social icons', 'Links']) {
    const block = page.getByRole('button', { name, exact: true });
    if (!(await block.count())) continue;
    await block.click();
    await page.getByRole('button', { name: `Remove ${name}` }).click();
    await saved(page);
  }
}

test('pictures of the guest flow, for its guide', async ({
  page,
  browser,
  context,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pictures on a computer');
  test.setTimeout(180_000);
  const phone = {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'light' as const,
  };

  // The team makes a permanent showcase to start from.
  await signInAs(page, 'e2e-staff');
  const handle = newHandle();
  await page.goto('/new');
  await page
    .getByLabel('Page name')
    .fill(`Christmas gifts ${handle.slice(-4)}`);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto('/staff/showcases');
  const make = page.locator('[data-make-showcase]');
  if ((await make.getAttribute('open')) === null)
    await make.locator('> summary').click();
  await page.getByLabel('The page’s address (its handle)').fill(handle);
  await page.getByLabel('The creator’s account').fill('@example.co');
  await confirmShowcase(page, '^Make it a showcase$', handle);
  await expect(page).toHaveURL(/done=made/);
  await page.goto(`/staff/showcases?q=${handle}`);
  await confirmShowcase(page, '^Make permanent$', handle);
  await expect(page.getByText('That showcase is permanent now')).toBeVisible();
  await page.goto(`/staff/showcases?q=${handle}`);
  const row = page.locator(`[data-showcase="${handle}"]`);
  await expect(row).toHaveAttribute('data-state', 'permanent');
  await confirmShowcase(page, '^Make a (new )?link$', handle);
  await expect(row).toContainText('The showcase is permanent, so use it on');
  const url = await row.locator('[data-share-link]').inputValue();
  const token = url.split('/').pop() ?? '';

  // guest.md: a visitor opens the showcase and finds Make a page like this.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.setViewportSize({ width: 1280, height: 800 });
  await visitor.goto(url);
  await visitor.locator('[data-showcase-banner] summary').hover();
  const like = visitor
    .locator('[data-showcase-details]')
    .getByRole('link', { name: 'Make a page like this' });
  await expect(like).toBeVisible();
  await mark(visitor, '[data-showcase-details] a[href*="quick=1"]', 1);
  await picture(visitor, 'guest-showcase');

  // The same on a phone.
  const small = await (await browser.newContext(phone)).newPage();
  await small.goto(url);
  await small.locator('[data-showcase-banner] summary').tap();
  await expect(
    small
      .locator('[data-showcase-details]')
      .getByRole('link', { name: 'Make a page like this' })
  ).toBeVisible();
  await picture(small, 'guest-phone-showcase');

  // After Continue as guest on Buildbase's sign-in, the copy opens at once
  // in the editor, with the guest banner.
  await signInAs(page, `e2e-guest-${randomUUID()}`);
  await page.goto(`/new?showcase=${token}&quick=1`);
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?made=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await expect(page.locator('[data-guest-banner]')).toBeVisible();
  await picture(page, 'guest-editor');

  // The account menu: Guest, and Save my page where Sign out would be.
  await (await accountButton(page, 'Guest')).click();
  await expect(
    page.locator('[data-guest-save-menu]').filter({ visible: true })
  ).toBeVisible();
  await picture(page, 'guest-account-menu');
  await page.keyboard.press('Escape');

  // The editor on a phone, for the same guest.
  const smallGuest = await (await browser.newContext(phone)).newPage();
  await smallGuest
    .context()
    .addCookies(
      (await context.cookies()).filter((one) => one.name.startsWith('bb-'))
    );
  await smallGuest.goto(`${APP}/sites/${id}/edit`);
  await expect(smallGuest.locator('[data-guest-banner]')).toBeVisible();
  await picture(smallGuest, 'guest-phone-editor');

  // Buy asks for an email first.
  await readyToBuy(page, id);
  await page.goto(`/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Buy for $9' }).click();
  const step = page.locator('[data-guest-buy]');
  await expect(step).toContainText(
    'Where should we send your receipt and sign-in?'
  );
  await toTop(page, '[data-guest-buy]');
  await picture(page, 'guest-buy-email');

  // An email that already has an account: sign in and keep the page.
  await page.getByLabel('Email').fill('taken@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(step).toContainText(
    'You already have a Levuche account with this email.'
  );
  await toTop(page, '[data-guest-buy]');
  await picture(page, 'guest-buy-has-account');

  // A new email: the 6-digit code.
  await page.getByLabel('Email').fill('maya@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(step).toContainText('We sent it to maya@example.com');
  await toTop(page, '[data-guest-buy]');
  await picture(page, 'guest-buy-code');

  // The right code: an account now, and the checkout opens.
  await page.getByLabel('6-digit code').fill('123456');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByRole('heading', { name: 'Pay $9.00' })).toBeVisible();
  await picture(page, 'guest-checkout');

  // A second guest whose email has an account signs in, and the page comes
  // along into a new workspace of that account.
  const other = await (await browser.newContext()).newPage();
  await other.setViewportSize({ width: 1280, height: 800 });
  await signInAs(other, `e2e-guest-${randomUUID()}`);
  await other.goto(`${APP}/new?showcase=${token}&quick=1`);
  await expect(other).toHaveURL(/\/sites\/[^/]+\/edit\?made=1$/);
  const otherId = other.url().split('/sites/')[1].split('/')[0];
  await readyToBuy(other, otherId);
  await other.goto(`${APP}/sites/${otherId}/publish`);
  await other.getByRole('button', { name: 'Buy for $9' }).click();
  await other.getByLabel('Email').fill('taken@example.com');
  await other.getByRole('button', { name: 'Send code' }).click();
  // The stand-in's sign-in page waits, as a person would (see guest.spec).
  await other.route(`${MOCK}/hosted**`, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Sign in</title>' })
  );
  const signedOut = other.waitForResponse('**/api/auth/signout');
  await other
    .getByRole('button', { name: 'Sign in and keep this page' })
    .click();
  await signedOut;
  await other.waitForURL(`${MOCK}/hosted**`);
  const ticket = (await other.context().cookies()).find(
    (one) => one.name === 'lv-move'
  );
  // The SDK keeps "come back to /move" in the browser's storage and would go
  // there a second time once the ticket is used, landing on ?moved=missing
  // (see guest.spec). Signing in another way here, clear it first.
  await other.goto(`${APP}/robots.txt`);
  await other.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('saas-auth-intent')) localStorage.removeItem(key);
  });
  await signInAs(other, newCreator());
  await other.context().addCookies([ticket!]);
  await other.goto(`${APP}/`);
  await expect(other).toHaveURL(/\/sites\/[^/]+\/publish\?done=moved$/);
  await expect(
    other.getByText('Your page is in your account now.')
  ).toBeVisible();
  await picture(other, 'guest-moved');
});
