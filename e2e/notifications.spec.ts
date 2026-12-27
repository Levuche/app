import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { findLayoutProblems } from './layout';
import { APP, draftPage, MOCK, newCreator, signInAs } from './live-page';

// The notification bell beside Publish and the panel it opens: Buildbase's
// list of everything it sent the person, against the stand-in Buildbase
// server. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const bell = (page: Page) => page.locator('[data-notification-bell]');
const panel = (page: Page) => page.locator('[data-notification-panel]');

/** Sends the person behind `session` notifications, newest first. */
async function send(
  request: APIRequestContext,
  session: string,
  items: Record<string, unknown>[]
) {
  const sent = await request.post(`${MOCK}/e2e/notifications`, {
    data: { session, items },
  });
  expect(sent.ok()).toBe(true);
}

const sentBy = {
  email: { email: { status: 'sent', openedAt: null, clickedAt: null } },
  push: { push: { status: 'sent', clickedAt: null } },
  both: {
    email: { status: 'sent', openedAt: null, clickedAt: null },
    push: { status: 'sent', clickedAt: null },
  },
  failed: { push: { status: 'failed', clickedAt: null } },
} as const;

test('the panel lists every notification, however it was sent', async ({
  page,
  request,
}) => {
  const session = newCreator();
  await signInAs(page, session);
  // One for each way Buildbase can deliver: email, push, both, one that
  // failed, and one with neither switched on. Then more than a page of them.
  const kinds = [
    { title: 'Order receipt', channels: sentBy.email },
    { title: 'Message received', channels: sentBy.push },
    { title: 'New booking', channels: sentBy.both },
    { title: 'Payment failed', channels: sentBy.failed },
    { title: 'Role updated' },
  ];
  await send(request, session, [
    ...kinds,
    ...Array.from({ length: 18 }, (_, at) => ({ title: `Earlier ${at + 1}` })),
  ]);

  await page.goto(`${APP}/new`);
  await expect(bell(page)).toHaveAccessibleName('Notifications, 23 unread');
  await expect(bell(page).locator('[data-unread]')).toHaveText('9+');
  await bell(page).click();
  await expect(panel(page)).toBeVisible();
  for (const { title } of kinds)
    await expect(panel(page).getByText(title, { exact: true })).toBeVisible();
  await expect(panel(page).getByText('Not delivered')).toBeVisible();
  await expect(panel(page).getByRole('listitem')).toHaveCount(20);
  await panel(page).getByRole('button', { name: 'Load more' }).click();
  await expect(panel(page).getByRole('listitem')).toHaveCount(23);

  // A press on one marks it read, and the bell counts down with it.
  await panel(page).getByText('Role updated', { exact: true }).click();
  await expect(bell(page)).toHaveAccessibleName('Notifications, 22 unread');
  await panel(page).getByRole('button', { name: 'Mark all as read' }).click();
  await expect(bell(page)).toHaveAccessibleName('Notifications');
  await expect(bell(page).locator('[data-unread]')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(bell(page)).toBeFocused();

  // Only ever their own: another person's bell is empty.
  await signInAs(page, newCreator());
  await page.goto(`${APP}/new`);
  await expect(bell(page)).toHaveAccessibleName('Notifications');
  await bell(page).click();
  await expect(panel(page)).toContainText('all caught up');
  await expect(panel(page).getByRole('listitem')).toHaveCount(0);
});

test('a notification opens what it is about', async ({ page, request }) => {
  const session = newCreator();
  await signInAs(page, session);
  const { id } = await draftPage(page, 'Bell links');
  await send(request, session, [
    { title: 'New answer', workspaceId: id, link: `/sites/${id}/answers` },
    { title: 'Payment failed', workspaceId: id, link: '/settings/billing' },
  ]);
  await page.goto(`${APP}/sites/${id}`);
  await bell(page).click();
  await panel(page).getByText('New answer', { exact: true }).click();
  await expect(page).toHaveURL(`${APP}/sites/${id}/answers`);
  await expect(panel(page)).toBeHidden();

  // Buildbase's own billing address is the page's Payment row here.
  await bell(page).click();
  await panel(page).getByText('Payment failed', { exact: true }).click();
  await expect(page).toHaveURL(
    `${APP}/sites/${id}/settings?open=payment#payment`
  );
});

test('one sent without a link, or with this app’s full address, opens too', async ({
  page,
  request,
}) => {
  const session = newCreator();
  await signInAs(page, session);
  const { id } = await draftPage(page, 'Bell screens');
  await send(request, session, [
    {
      title: 'Invitation accepted',
      event: 'workspace.invitation_accepted',
      workspaceId: id,
    },
    {
      title: 'New sale',
      event: 'selling:sale',
      workspaceId: id,
      // As Buildbase sends one: the address as it was set, and the link
      // through its own check, which a press here doesn't need.
      url: `${APP}/sites/${id}/answers?order=o1`,
      link: 'https://checked.example.com/link/abc',
    },
  ]);
  await page.goto(`${APP}/sites/${id}`);
  await bell(page).click();
  await panel(page).getByText('Invitation accepted', { exact: true }).click();
  await expect(page).toHaveURL(`${APP}/sites/${id}/settings?open=team#team`);

  await bell(page).click();
  await panel(page).getByText('New sale', { exact: true }).click();
  await expect(page).toHaveURL(`${APP}/sites/${id}/answers?order=o1`);
});

test('a billing push opens the creator’s page, not "not found"', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const { id } = await draftPage(page, 'Billing push');
  await page.goto(`${APP}/settings/billing`);
  await expect(page).toHaveURL(`${APP}/sites/${id}`);
});

test('the bell sits right beside Publish and the panel fits', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(180_000);
  const session = newCreator();
  await signInAs(page, session);
  const { id } = await draftPage(page, 'A page with a rather long name');
  await send(request, session, [
    {
      title: 'A notification with quite a long title that has to be cut short',
      body: 'And a body of a few lines, so that the panel shows how it holds a longer message from Buildbase without running past its own side.',
      channels: sentBy.both,
    },
    { title: 'Booking accepted', body: 'See you then.' },
  ]);

  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${APP}/sites/${id}`);
    await expect(bell(page).locator('[data-unread]')).toHaveText('2');
    const publish = page.locator('[data-shell-publish]');
    const [left, right] = [
      (await bell(page).boundingBox())!,
      (await publish.boundingBox())!,
    ];
    const gap = right.x - (left.x + left.width);
    expect(gap, `beside Publish at ${width} px`).toBeGreaterThanOrEqual(0);
    expect(gap, `beside Publish at ${width} px`).toBeLessThanOrEqual(16);

    await bell(page).click();
    await expect(panel(page).getByRole('listitem')).toHaveCount(2);
    const box = (await panel(page).boundingBox())!;
    // The words use the row's whole width with a mouse: Buildbase's hover
    // buttons take the time's place rather than a column of their own.
    if (width >= 1024 && !isMobile) {
      const row = panel(page).getByRole('listitem').first();
      const words = (await row.getByRole('button').first().boundingBox())!;
      const line = (await row.boundingBox())!;
      expect(line.x + line.width - (words.x + words.width)).toBeLessThanOrEqual(
        12
      );
      await row.hover();
      await expect(
        row.getByRole('button', { name: 'Archive', exact: true })
      ).toBeVisible();
      await expect(row.locator('time')).toBeHidden();
    }
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(left.y + left.height);
    expect(
      await findLayoutProblems(page, { within: '[data-notification-panel]' })
    ).toEqual([]);
  }

  // The editor has its own Publish, and gives its buttons the room on a
  // narrow phone.
  for (const [width, shown] of [
    [360, false],
    [390, true],
    [768, true],
    [1024, true],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${APP}/sites/${id}/edit`);
    const publish = page.locator('[data-top-bar] [data-open-publish]');
    await expect(publish).toBeVisible();
    await expect(bell(page)).toBeVisible({ visible: shown });
    if (!shown) continue;
    const [left, right] = [
      (await bell(page).boundingBox())!,
      (await publish.boundingBox())!,
    ];
    expect(left.x + left.width).toBeLessThanOrEqual(right.x);
    expect(
      right.x + right.width,
      `Publish on the screen at ${width} px`
    ).toBeLessThanOrEqual(width);
  }
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the open panel has no accessibility problems in ${scheme}`, async ({
    page,
    request,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const session = newCreator();
    await signInAs(page, session);
    await send(request, session, [
      { title: 'New booking', body: 'Tuesday at 10', channels: sentBy.both },
    ]);
    await page.goto(`${APP}/new`);
    await bell(page).click();
    await expect(panel(page).getByRole('listitem')).toHaveCount(1);
    await expectNoA11yViolations(page);
  });
}
