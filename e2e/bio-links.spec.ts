import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, MOCK, newCreator, newHandle, signInAs } from './live-page';

// Links for your bios (#462) in Settings: the page's address tagged for
// each place, ready to copy, with a QR code; and one to tag for anywhere
// else. Against the stand-in Buildbase server: skipped on a preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

async function makeSite(page: import('@playwright/test').Page) {
  const handle = newHandle();
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Bio links');
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  return { id: page.url().split('/sites/')[1].split('/')[0], handle };
}

test('a creator copies a tagged address for each bio, and makes their own', async ({
  page,
  context,
}, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signInAs(page, newCreator());
  const { id, handle } = await makeSite(page);

  // The Stats tab's empty state leads here.
  await page.goto(`${APP}/sites/${id}/stats`);
  await page
    .locator('[data-stats-empty]')
    .getByRole('link', { name: 'Links for your bios' })
    .click();
  await expect(page).toHaveURL(/open=bio-links#bio-links$/);

  const row = page.locator('[data-setting-row="bio-links"]');
  await expect(row.locator('summary')).toContainText('9 ready to copy');
  await expect(row.locator('[data-bio-link]')).toHaveCount(9);
  const address = `https://${handle}.levuche.page/`;
  const instagram = row.locator('[data-bio-link="instagram"]');
  await expect(instagram.locator('[data-bio-address]')).toHaveText(
    `${address}?utm_source=instagram&utm_medium=bio`
  );
  await expect(
    row.locator('[data-bio-link="email"] [data-bio-address]')
  ).toHaveText(`${address}?utm_source=email_signature&utm_medium=email`);
  await expectNoA11yViolations(page);

  await instagram.getByRole('button', { name: 'Copy link' }).click();
  await expect(instagram.getByRole('status')).toHaveText('Copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `${address}?utm_source=instagram&utm_medium=bio`
  );
  // Its QR code, an SVG to save, holds the address with the scan marker
  // and is titled with the plain one.
  const qr = instagram.locator('[data-bio-qr]');
  await expect(qr).toHaveAttribute('download', 'instagram-qr-code.svg');
  const svg = decodeURIComponent(
    ((await qr.getAttribute('href')) ?? '').split(',').slice(1).join(',')
  );
  expect(svg.match(/<title>([^<]*)<\/title>/)?.[1]).toBe(
    `${address}?utm_source=instagram&#38;utm_medium=bio`
  );

  // Somewhere else: typed tags are cleaned as Stats keeps them.
  const custom = row.locator('[data-bio-custom]');
  await expect(custom).toContainText('Type a source to get your address.');
  await custom.getByLabel('Where you share it').fill('My Podcast');
  await custom.getByLabel('What kind of place').fill('Audio');
  await custom.getByLabel('What it’s for').fill('maya@example.com');
  await expect(custom.locator('[data-bio-hint="campaign"]')).toContainText(
    'email address or an id'
  );
  await expect(custom.getByLabel('What it’s for')).toHaveAttribute(
    'aria-invalid',
    'true'
  );
  await expect(custom.locator('[data-bio-address]')).toHaveText(
    `${address}?utm_source=my_podcast&utm_medium=audio`
  );
  await custom.getByLabel('What it’s for').fill('Spring');
  await expect(custom.locator('[data-bio-address]')).toHaveText(
    `${address}?utm_source=my_podcast&utm_medium=audio&utm_campaign=spring`
  );
  await custom.getByRole('button', { name: 'Copy link' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `${address}?utm_source=my_podcast&utm_medium=audio&utm_campaign=spring`
  );
  await expectNoA11yViolations(page);
  await row.screenshot({ path: testInfo.outputPath('bio-links.png') });
});

test('a viewer can copy them too', async ({ page, request }) => {
  await signInAs(page, newCreator());
  const { id, handle } = await makeSite(page);
  const viewer = newCreator();
  expect(
    (
      await request.post(`${MOCK}/e2e/members`, {
        data: { workspaceId: id, session: viewer, role: 'viewer' },
      })
    ).ok()
  ).toBe(true);
  await signInAs(page, viewer);
  await page.goto(`${APP}/sites/${id}/settings?open=bio-links`);
  const row = page.locator('[data-setting-row="bio-links"]');
  await expect(
    row.locator('[data-bio-link="tiktok"] [data-bio-address]')
  ).toHaveText(
    `https://${handle}.levuche.page/?utm_source=tiktok&utm_medium=bio`
  );
  await expect(
    row.locator('[data-bio-link="tiktok"]').getByRole('button', {
      name: 'Copy link',
    })
  ).toBeEnabled();
});
