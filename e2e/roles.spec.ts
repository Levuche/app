import { expect, type Page, test } from '@playwright/test';
import { MOCK, newCreator, newHandle, signInAs } from './live-page';

// Every role on one page (#441), against the stand-in Buildbase server
// (e2e/mock-buildbase.mjs): what each sees on Settings, and what the server
// refuses whatever the screen shows. The matrix is docs/ROLES.md's; the
// lines are WHO_CAN's in src/lib/permissions.ts. Skipped on a deployed
// preview, where the same run happens by hand on app-dev. Each person signs
// in through a blank page, since going to the address already open (with
// its #more) would only scroll it, not load it again as the next person.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

type Role = 'owner' | 'admin' | 'editor' | 'viewer';

/**
 * What each role should see on Settings: a "who can" line where a control
 * is theirs not to use, and the controls themselves where it is.
 */
const EXPECTED: Record<
  Role,
  {
    readOnly: boolean;
    leave: boolean;
    deleteButton: boolean;
    whoCan: string[];
    sell: boolean;
  }
> = {
  owner: {
    readOnly: false,
    leave: false,
    deleteButton: true,
    whoCan: [],
    sell: true,
  },
  admin: {
    readOnly: false,
    leave: true,
    deleteButton: false,
    whoCan: ['delete'],
    sell: true,
  },
  editor: {
    readOnly: false,
    leave: true,
    deleteButton: false,
    whoCan: ['rename', 'manage', 'receipts', 'delete'],
    sell: false,
  },
  viewer: {
    readOnly: true,
    leave: true,
    deleteButton: false,
    whoCan: ['rename', 'manage', 'receipts', 'delete'],
    sell: false,
  },
};

const ROLES = Object.keys(EXPECTED) as Role[];

/** Makes a page as `owner` and answers its workspace id. */
async function makeSite(page: Page, owner: string) {
  await signInAs(page, owner);
  await page.goto('/new');
  await page.getByLabel('Page name').fill('Team page');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  return page.url().split('/sites/')[1].split('/')[0];
}

/** Putting a section on sale, asked of the server directly. */
const putOnSale = (page: Page, id: string) =>
  page.evaluate(async (workspaceId) => {
    const answer = await fetch(`/api/sites/${workspaceId}/sale-card`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const body = (await answer.json().catch(() => ({}))) as {
      error?: string;
    };
    return { status: answer.status, error: body.error };
  }, id);

test('each role sees and may do what the matrix says, on one page', async ({
  page,
  request,
}) => {
  const people: Record<Role, string> = {
    owner: newCreator(),
    admin: newCreator(),
    editor: newCreator(),
    viewer: newCreator(),
  };
  const id = await makeSite(page, people.owner);
  for (const role of ['admin', 'editor', 'viewer'] as const) {
    const added = await request.post(`${MOCK}/e2e/members`, {
      data: { workspaceId: id, session: people[role], role },
    });
    expect(added.ok(), role).toBe(true);
  }

  for (const role of ROLES) {
    const want = EXPECTED[role];
    await test.step(role, async () => {
      await signInAs(page, people[role]);
      await page.goto(`/sites/${id}/settings?open=more#more`);
      await expect(
        page.getByRole('heading', { name: 'Settings', level: 1 })
      ).toBeVisible();

      await expect(page.locator('[data-read-only-notice]')).toHaveCount(
        want.readOnly ? 1 : 0
      );
      await expect(page.locator('[data-leave-page]')).toHaveCount(
        want.leave ? 1 : 0
      );
      await expect(
        page.getByRole('button', { name: 'Delete page', exact: true })
      ).toHaveCount(want.deleteButton ? 1 : 0);
      for (const action of ['rename', 'manage', 'receipts', 'delete'])
        await expect(
          page.locator(`[data-who-can="${action}"]`),
          `${role}: who can ${action}`
        ).toHaveCount(want.whoCan.includes(action) ? 1 : 0);

      // The server asks again, whatever the screen showed.
      const sale = await putOnSale(page, id);
      if (want.sell) expect(sale.error, role).not.toBe('not_allowed');
      else expect(sale, role).toEqual({ status: 403, error: 'not_allowed' });
    });
  }
});

test('a role lowered while the page is open counts on the next visit', async ({
  page,
  request,
}) => {
  const owner = newCreator();
  const editor = newCreator();
  const id = await makeSite(page, owner);
  await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'editor' },
  });

  await signInAs(page, editor);
  await page.goto(`/sites/${id}/settings`);
  await expect(page.locator('[data-read-only-notice]')).toHaveCount(0);

  await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'viewer' },
  });
  await page.reload();
  await expect(page.locator('[data-read-only-notice]')).toHaveCount(1);
  await expect(
    page.locator('[data-read-only-notice] [data-guide-link="team"]')
  ).toBeVisible();

  await request.delete(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor },
  });
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'You’re no longer on this page' })
  ).toBeVisible();
});

test('someone who leaves is told they left, not that they were taken off', async ({
  page,
  request,
}) => {
  const owner = newCreator();
  const editor = newCreator();
  const id = await makeSite(page, owner);
  await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'editor' },
  });

  await signInAs(page, editor);
  await page.goto(`/sites/${id}/settings?open=team#team`);
  await page.getByRole('button', { name: 'Leave this page' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Leave', exact: true })
    .click();
  // Leaving sends them Home, and Home sends someone with no pages on to
  // /new. Which URL the check catches depends on timing, so allow both.
  await expect(page).toHaveURL(/\/(new)?$/);

  await page.goto(`/sites/${id}`);
  await expect(
    page.getByRole('heading', { name: 'You left this page' })
  ).toBeVisible();
});
