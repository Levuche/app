import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { newCreator, signInAs, teamPage } from './live-page';

// Own domains (#590, #591) against the stand-in Buildbase (the yearly
// domain add-on, e2e/mock-buildbase.mjs) and the stand-in Cloudflare and
// DNS (DOMAINS_STANDIN in e2e.env: a domain with "unverified" in it has no
// TXT record, one with "waiting" never gets its certificate). Buying a
// year, adding a domain, the records and checks, a teammate who can only
// look, and the year ending. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

const MOCK = 'http://localhost:3101';
const domain = (word = 'www') =>
  `${word}.e2e-${randomUUID().slice(0, 8)}.example.com`;

test('the owner buys a domain year, adds a domain, and it goes live', async ({
  page,
  request,
}, info) => {
  const owner = newCreator();
  const id = await teamPage(page, request, owner);

  // A page that isn't bought is asked to buy itself first.
  await page.goto(`/sites/${id}/domain`);
  await expect(
    page.getByRole('heading', { name: 'Your own domain' })
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Make your page live first' })
  ).toBeVisible();

  // Bought: a domain year is offered at the stand-in's price.
  await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } });
  await page.reload();
  await expect(page.getByText(/^It’s \S+ a year for this page/)).toBeVisible();
  // The preview shows the address now and with a domain, and what stays.
  await expect(page.locator('[data-domain-preview]')).toContainText(
    'With your own domain'
  );
  await expect(page.locator('[data-domain-preview]')).toContainText(
    'link stays'
  );
  await expectNoA11yViolations(page);
  // Settings names the same yearly price where it offers the domain (#704).
  await page.goto(`/sites/${id}/settings?open=domain`);
  await expect(
    page.locator('[data-setting-row="domain"] [data-domain-price]')
  ).toContainText(/for \S+ a year\./);
  await page.goto(`/sites/${id}/domain`);
  if (info.project.name === 'desktop' || info.project.name === 'phone')
    await page.screenshot({
      path: info.outputPath(`domain-buy-${info.project.name}.png`),
      fullPage: true,
    });
  await page
    .getByRole('button', { name: /^Add your own domain, \S+ a year$/ })
    .click();
  await expect(page.getByRole('heading', { name: /^Pay / })).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/domain\\?done=paid`));
  await expect(page.getByRole('status').first()).toContainText(
    'Your own domain is on for a year'
  );

  // A domain that isn't one is refused; Levuche's own too.
  const field = page.getByLabel('Domain', { exact: true });
  await field.fill('levuche.page');
  await page.getByRole('button', { name: 'Add domain' }).click();
  await expect(
    page.getByText('That address belongs to Levuche.')
  ).toBeVisible();

  const host = domain();
  await field.fill(`https://${host.toUpperCase()}/`);
  await page.getByRole('button', { name: 'Add domain' }).click();
  await expect(page.getByRole('heading', { name: host })).toBeVisible();
  await expect(page.locator('[data-record="txt"]')).toContainText(
    `_levuche.${host}`
  );
  await expect(page.locator('[data-record="txt"]')).toContainText(
    'levuche-verify='
  );
  await expect(page.locator('[data-record="cname"]')).toContainText(
    'domains.levuche.page'
  );
  // Each copy button says which value it copies, not "Copy link".
  await expect(
    page.getByRole('button', { name: 'Copy the first setting’s value' })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Copy the second setting’s value' })
  ).toBeVisible();
  await expectNoA11yViolations(page);
  if (info.project.name === 'desktop' || info.project.name === 'phone')
    await page.screenshot({
      path: info.outputPath(`domain-records-${info.project.name}.png`),
      fullPage: true,
    });

  // Once checked it's live, and the page says so in place of the records.
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.locator('[data-domain-state="live"]')).toBeVisible();
  await expect(page.getByText(/^Live\. Visitors to /)).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-domain-check][data-done]')).toHaveCount(3);
  await expect(page.locator('[data-domain-year]')).toContainText('Paid until');
  await expectNoA11yViolations(page);
  if (info.project.name === 'desktop' || info.project.name === 'phone')
    await page.screenshot({
      path: info.outputPath(`domain-live-${info.project.name}.png`),
      fullPage: true,
    });

  // Home's link is the domain now; Settings says it's live.
  await page.goto(`/sites/${id}`);
  await expect(page.locator('[data-site-address]')).toContainText(host);
  await page.goto(`/sites/${id}/settings`);
  await expect(page.locator('[data-setting-row="domain"]')).toContainText(
    `${host}, live`
  );

  // The year ends: the domain stays, Home and the Domain page say so.
  await request.post(`${MOCK}/e2e/domain-ended`, { data: { workspaceId: id } });
  await page.goto(`/sites/${id}/domain`);
  await expect(page.locator('[data-domain-state="lapsed"]')).toBeVisible();
  await expect(page.getByText(/^Its year ended, so/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Turn your domain back on' })
  ).toBeVisible();
  await page.goto(`/sites/${id}`);
  await expect(page.locator('[data-domain-lapsed]')).toBeVisible();

  // Removing it brings the levuche.page address back.
  await page.goto(`/sites/${id}/domain`);
  await page.getByText('Remove domain', { exact: true }).click();
  await page.getByRole('button', { name: `Remove ${host}` }).click();
  await expect(page).toHaveURL(
    new RegExp(`/sites/${id}/domain\\?done=removed`)
  );
  await expect(page.getByText(/^Domain removed\./)).toBeVisible();
  await expect(page.locator('[data-domain-state="not-bought"]')).toBeVisible();
});

test('a domain without its TXT record waits, and teammates only look', async ({
  page,
  request,
}) => {
  const owner = newCreator();
  const editor = newCreator();
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });
  await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } });
  await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id, feature: 'domain' },
  });

  await page.goto(`/sites/${id}/domain`);
  const host = domain('unverified');
  await page.getByLabel('Domain', { exact: true }).fill(host);
  await page.getByRole('button', { name: 'Add domain' }).click();
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(
    page.getByText(/We can’t see the first setting yet/)
  ).toBeVisible();
  await expect(page.locator('[data-domain-state="checking"]')).toBeVisible();

  // An editor sees the domain and its records, with no buttons to change it.
  await signInAs(page, editor);
  await page.goto(`/sites/${id}/domain`);
  await expect(page.getByRole('heading', { name: host })).toBeVisible();
  await expect(page.locator('[data-record="cname"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check again' })).toHaveCount(
    0
  );
  await expect(page.getByText('Remove domain', { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /another year|back on|^Add your own/ })
  ).toHaveCount(0);
});
