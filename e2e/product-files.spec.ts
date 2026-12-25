import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { APP, livePage, MOCK, newCreator, signInAs } from './live-page';
import { DOWNLOAD_ITEM_TYPE } from './stand-in-selling.mjs';

// A download's files and its form sit side by side in one sheet (#1597).
// The form saves the whole product as it was when the sheet opened, so
// files added beside it since must still be there after the next save or
// publish, or buyers would find nothing to download. Against the stand-in
// Buildbase server, which saves an item whole as Buildbase does. Skipped on
// a deployed preview. Every name and amount here is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

/** A draft download with no files yet, open in its sheet. */
async function openDraft(page: Page, request: APIRequestContext) {
  const session = newCreator();
  await signInAs(page, session);
  const { id } = await livePage(page, request, 'Files kept');
  expect(
    (
      await request.post(`${MOCK}/e2e/seller`, {
        data: { workspaceId: id, state: 'ready' },
      })
    ).ok()
  ).toBe(true);
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: {
      workspaceId: id,
      title: 'Test guide',
      amount: 900,
      content: 'none',
      draft: true,
    },
  });
  expect(made.ok()).toBe(true);
  const itemId = ((await made.json()) as { id: string }).id;
  await page.route('**/api/v1/public/item-types', (route) =>
    route.fulfill({
      json: { itemTypes: [DOWNLOAD_ITEM_TYPE] },
      headers: {
        'access-control-allow-origin': APP,
        'access-control-allow-credentials': 'true',
      },
    })
  );
  await page.goto(`${APP}/sites/${id}/selling/products?product=${itemId}`);
  const sheet = page.locator(`[data-product-sheet="${itemId}"]`);
  await expect(sheet.locator('[data-download-no-files]')).toBeVisible();
  /** The product as Buildbase keeps it. */
  const kept = async () => {
    const answer = await request.get(
      `${MOCK}/api/v1/public/workspaces/${id}/items/${itemId}`,
      { headers: { 'x-session-id': session } }
    );
    expect(answer.ok()).toBe(true);
    const item = (await answer.json()) as {
      status: string;
      summary?: string;
      benefits: { kind: string }[];
    };
    return {
      status: item.status,
      summary: item.summary,
      gives: item.benefits.map((one) => one.kind),
    };
  };
  return { sheet, kept, itemId };
}

test('files added beside the form stay when the product is published', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const { sheet, kept } = await openDraft(page, request);
  const summary = sheet.getByLabel('Summary');
  await summary.fill('Typed before the files');
  await sheet.locator('[data-download-add-files]').click();
  await expect(sheet.locator('[data-download-series]')).toBeAttached();
  expect((await kept()).gives).toEqual(['file']);
  // What was typed and not saved yet is still in the form.
  await expect(summary).toHaveValue('Typed before the files');

  await sheet.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(kept).toEqual({
    status: 'published',
    summary: 'Typed before the files',
    gives: ['file'],
  });
  await expect(sheet.locator('[data-download-series]')).toBeAttached();
  await expect(sheet.locator('[data-download-no-files]')).toHaveCount(0);

  // And on the next save, from the form as it opened again.
  await summary.fill('Typed after');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(async () => (await kept()).summary).toBe('Typed after');
  await expect.poll(async () => (await kept()).gives).toEqual(['file']);
});

test('the creator is told when the files could not be kept', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const { sheet, itemId } = await openDraft(page, request);
  await sheet.locator('[data-download-add-files]').click();
  await expect(sheet.locator('[data-download-series]')).toBeAttached();

  // From here Buildbase refuses every save that carries the files.
  await page.route(`**/items/${itemId}`, (route) => {
    const asked = route.request();
    if (asked.method() !== 'PUT' || !asked.postData()?.includes('"file"'))
      return route.fallback();
    return route.abort();
  });
  await sheet.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Saved, but its files came off')).toBeVisible();
  await expect(sheet.locator('[data-download-no-files]')).toBeVisible();
});
