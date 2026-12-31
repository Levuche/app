import { expect, type Page, test } from '@playwright/test';
import { APP, newCreator, setRole, signInAs, teamPage } from './live-page';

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
    /** Changes and publishes the page: the editor and Brand screens. */
    edits: boolean;
  }
> = {
  owner: {
    readOnly: false,
    leave: false,
    deleteButton: true,
    whoCan: [],
    sell: true,
    edits: true,
  },
  admin: {
    readOnly: false,
    leave: true,
    deleteButton: false,
    whoCan: ['delete'],
    sell: true,
    edits: true,
  },
  editor: {
    readOnly: false,
    leave: true,
    deleteButton: false,
    whoCan: [
      'rename',
      'manage',
      'verifySearch',
      'receipts',
      'connectEmailTools',
      'delete',
    ],
    sell: false,
    edits: true,
  },
  viewer: {
    readOnly: true,
    leave: true,
    deleteButton: false,
    whoCan: [
      'rename',
      'manage',
      'verifySearch',
      'receipts',
      'connectEmailTools',
      'delete',
    ],
    sell: false,
    edits: false,
  },
};

const ROLES = Object.keys(EXPECTED) as Role[];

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
  const id = await teamPage(page, request, people.owner, {
    [people.admin]: 'admin',
    [people.editor]: 'editor',
    [people.viewer]: 'viewer',
  });

  for (const role of ROLES) {
    const want = EXPECTED[role];
    await test.step(role, async () => {
      await signInAs(page, people[role]);
      // Design, at Brand's old address: only someone who changes the page
      // may pick a look or change the logo.
      await page.goto(`/sites/${id}/brand`);
      await expect(page).toHaveURL(/\/edit\?tab=design$/);
      await expect(page.locator('[data-look="night"] input'), role).toBeEnabled(
        { enabled: want.edits }
      );
      await expect(
        page.locator('[data-design-logo] [data-site-setting]'),
        role
      ).toHaveCount(want.edits ? 1 : 0);
      // The editor: Publish for those who change the page, the read-only
      // words for everyone else (#436).
      await page.goto(`/sites/${id}/edit`);
      await expect(page.locator('[data-open-publish]'), role).toHaveCount(
        want.edits ? 1 : 0
      );
      await expect(
        page.getByText('You can look at this page, but not change it.', {
          exact: false,
        }),
        role
      ).toHaveCount(want.edits ? 0 : 1);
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
      for (const action of [
        'rename',
        'manage',
        'verifySearch',
        'receipts',
        'connectEmailTools',
        'delete',
      ])
        await expect(
          page.locator(`[data-who-can="${action}"]`),
          `${role}: who can ${action}`
        ).toHaveCount(want.whoCan.includes(action) ? 1 : 0);

      // See what buyers see (#189) is the seller's, as Put on sale is: for
      // anyone else its address is not found.
      if (!want.sell) {
        const answer = await page.goto(`/sites/${id}/buyers/any`);
        expect(answer?.status(), role).toBe(404);
      }

      // Orders and their CSV are for the owner and admins (#438); anyone
      // else lands on Start selling, which says who to ask.
      await page.goto(`/sites/${id}/selling/orders`);
      await expect(page, role).toHaveURL(
        want.sell ? /\/selling\/orders$/ : /\/selling\/setup$/
      );
      const csv = await page.request.get(`${APP}/api/sites/${id}/orders`);
      expect(csv.status() === 403, `${role}: the orders CSV`).toBe(!want.sell);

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
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });

  await signInAs(page, editor);
  await page.goto(`/sites/${id}/settings`);
  await expect(page.locator('[data-read-only-notice]')).toHaveCount(0);

  await setRole(request, id, editor, 'viewer');
  await page.reload();
  await expect(page.locator('[data-read-only-notice]')).toHaveCount(1);
  await expect(
    page.locator('[data-read-only-notice] [data-guide-link="team"]')
  ).toBeVisible();

  await setRole(request, id, editor, null);
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'You’re no longer on this page' })
  ).toBeVisible();
});

test('a role lowered before a save is refused, and the screen turns read-only with what was typed', async ({
  page,
  request,
}) => {
  const owner = newCreator();
  const editor = newCreator();
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });

  await signInAs(page, editor);
  await page.goto(`/sites/${id}/settings?open=footer#footer`);
  const footer = page.locator('[data-footer-settings]');
  await footer.getByLabel('Credits').fill('Photos by Ana');

  // An admin makes them a viewer while the footer is open and typed in.
  await setRole(request, id, editor, 'viewer');
  await footer.getByRole('button', { name: 'Save footer' }).click();

  // The server refuses in WHO_CAN's words, and the screen redraws
  // read-only (#437), with what they typed still there to copy.
  await expect(footer.locator('[data-footer-status]')).toHaveText(
    'You can look at this page, but not change it. An admin can make you an editor.'
  );
  await expect(page.locator('[data-read-only-notice]')).toHaveCount(1);
  await expect(footer.getByLabel('Credits')).toHaveValue('Photos by Ana');
  await expect(footer.getByLabel('Credits')).toBeDisabled();
  await expect(footer.getByRole('button', { name: 'Save footer' })).toHaveCount(
    0
  );
});

test('someone who leaves is told they left, not that they were taken off', async ({
  page,
  request,
}) => {
  const owner = newCreator();
  const editor = newCreator();
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });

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
