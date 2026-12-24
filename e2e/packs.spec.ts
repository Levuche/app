import { createHash, randomUUID } from 'node:crypto';
import { mintAgentToken } from '@buildbase/sdk/mcp';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// Section packs (#196) against the stand-in Buildbase server, which offers
// each pack as an add-on (pack-growth and so on) at a made-up test amount
// (e2e/mock-buildbase.mjs): the lock in Add a section shows the offer's
// price, buying grants the pack's feature and comes back to Settings >
// Section packs, an editor without billing rights is refused even when the
// form is sent, a page whose entitlement can't be read fails closed, and an
// agent can only ask, the creator confirming and paying. No price is
// written here: the tests read whatever the stand-in offers. Skipped on a
// deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';
const MOCK = 'http://localhost:3101';
// The same values are in e2e/e2e.env (made up, test only).
const SECRET = 'e2e-agent-signing-secret-not-a-real-one-0000000000';

const newCreator = () => `e2e-${randomUUID()}`;
const newHandle = () => `t-${randomUUID().slice(0, 8)}`;
/** Whatever the stand-in’s made-up amount reads as, in any currency. */
const PRICE = String.raw`\S*\d[\d.,]*`;

async function signInAs(page: Page, session: string) {
  await page.goto('about:blank');
  await page.context().clearCookies();
  await page.context().addCookies([{ name: COOKIE, value: session, url: APP }]);
}

async function makeSite(page: Page, name: string) {
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  return page.url().split('/sites/')[1].split('/')[0];
}

async function openAddSection(page: Page, id: string) {
  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet.getByLabel('Find a section').fill('reviews');
  return sheet;
}

const packsRow = (page: Page) => page.locator('[data-setting-row="packs"]');
const packItem = (page: Page, pack: string) =>
  page.locator(`[data-setting-row="packs"] [data-pack="${pack}"]`);

test('the lock shows the price, and buying a pack makes it the page’s', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Pack buyer');

  // Add a section: the locked section's pack, with the offer's price.
  const sheet = await openAddSection(page, id);
  const row = sheet.locator('[data-section="review-summary"]');
  await expect(row.locator('[data-pack-lock]')).toHaveText(
    new RegExp(`^Growth pack · ${PRICE} for this page$`)
  );
  await row.click();
  const note = sheet.locator('[data-section-note="review-summary"]');
  await expect(note).toContainText('It’s in the Growth pack.');
  await expect(note.locator('[data-pack-lock]')).toHaveText(
    new RegExp(`^Growth pack · ${PRICE} for this page$`)
  );
  await expect(note).toContainText(
    'Buy the Growth pack for this page in Settings, under Section packs.'
  );
  await expectNoA11yViolations(page);
  await note.getByRole('link', { name: 'See section packs' }).click();

  // Settings > Section packs, open: none owned, each with its price.
  await expect(page).toHaveURL(
    new RegExp(`/sites/${id}/settings\\?open=packs#packs$`)
  );
  await expect(packsRow(page).locator('summary')).toContainText('None yet');
  await expect(packItem(page, 'growth')).toContainText(
    new RegExp(`${PRICE} for this page`)
  );
  await expectNoA11yViolations(page);

  // Leaving the checkout charges nothing.
  await packItem(page, 'developer')
    .getByRole('button', { name: /^Buy the Developer pack for / })
    .click();
  await expect(page.getByRole('heading', { name: /^Pay / })).toBeVisible();
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'You didn’t finish paying, so nothing was charged.'
  );
  await expect(packItem(page, 'developer')).not.toHaveAttribute(
    'data-pack-owned',
    ''
  );

  // Paying grants the pack's feature, and Settings says so.
  await packItem(page, 'growth')
    .getByRole('button', { name: /^Buy the Growth pack for / })
    .click();
  await expect(page.getByRole('heading', { name: /^Pay / })).toBeVisible();
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(/done=pack-paid&pack=growth#packs$/);
  await expect(page.getByRole('status').first()).toHaveText(
    'Thanks, the Growth pack is yours for this page.'
  );
  await expect(packItem(page, 'growth')).toHaveAttribute('data-pack-owned', '');
  await expect(packItem(page, 'growth')).toContainText('Yours on this page');
  await expect(packItem(page, 'growth').getByRole('button')).toHaveCount(0);
  await expect(packsRow(page).locator('summary')).toContainText('Growth pack');

  // The lock in Add a section now says the page has it.
  const again = await openAddSection(page, id);
  await expect(
    again.locator('[data-section="review-summary"] [data-pack-lock]')
  ).toHaveText('Growth pack · on this page');
});

test('an editor without billing rights can’t buy a pack', async ({
  page,
  request,
}) => {
  const admin = newCreator();
  await signInAs(page, admin);
  const id = await makeSite(page, 'Admins buy');
  const editor = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'editor' },
  });
  expect(added.ok()).toBe(true);

  // The editor sees the packs and their prices, but no Buy.
  await signInAs(page, editor);
  await page.goto(`/sites/${id}/settings?open=packs#packs`);
  await expect(packItem(page, 'growth')).toContainText(
    'Ask an admin of this page to buy it.'
  );
  await expect(packsRow(page).getByRole('button')).toHaveCount(0);

  // A form an admin was shown, sent with the editor's session, is refused
  // on the server: no checkout opens and nothing is bought.
  await signInAs(page, admin);
  await page.goto(`/sites/${id}/settings?open=packs#packs`);
  const buy = packItem(page, 'growth').getByRole('button', {
    name: /^Buy the Growth pack for /,
  });
  await expect(buy).toBeVisible();
  await page.context().clearCookies();
  await page.context().addCookies([{ name: COOKIE, value: editor, url: APP }]);
  await buy.click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Only admins of this page can buy section packs. Ask one of them.'
  );
  await expect(page).toHaveURL(new RegExp(`^${APP}/sites/${id}/settings`));
  await expect(packItem(page, 'growth')).not.toHaveAttribute(
    'data-pack-owned',
    ''
  );
});

test('packs that can’t be read fail closed', async ({ page, request }) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Can’t tell');
  // As if Buildbase sent no entitlement it composed, though it lists a
  // pack's feature as on: nothing counts as owned, nothing is sold.
  for (const data of [
    { workspaceId: id, feature: 'pack-growth' },
    { workspaceId: id, known: false },
  ])
    expect(
      (
        await request.post(
          `${MOCK}/e2e/${'known' in data ? 'entitlement' : 'paid'}`,
          { data }
        )
      ).ok()
    ).toBe(true);

  await page.goto(`/sites/${id}/settings?open=packs#packs`);
  await expect(packsRow(page).locator('summary')).toContainText(
    'Can’t check right now'
  );
  await expect(packsRow(page)).toContainText(
    'Section packs can’t be checked right now.'
  );
  await expect(packsRow(page).getByRole('button')).toHaveCount(0);

  // Add a section names no pack it can't price (#660).
  const sheet = await openAddSection(page, id);
  await expect(sheet.getByText('No sections match “reviews”')).toBeVisible();
  await sheet.getByLabel('Find a section').fill('');
  await expect(sheet.locator('[data-section="faq-list"]')).toBeVisible();
  await expect(sheet.locator('[data-section-locked]')).toHaveCount(0);
});

test('an agent can only ask; the creator confirms and pays', async ({
  page,
  request,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Runs once');
  const session = newCreator();
  await signInAs(page, session);
  const id = await makeSite(page, 'Agent asks');

  // A token for the same person, with the buying permission.
  const { token } = await mintAgentToken({
    claims: {
      id: createHash('sha256').update(session).digest('hex').slice(0, 24),
      email: 'creator@example.com',
      clientId: 'e2e-agent',
      scope: ['sites:read', 'sites:billing'],
      resource: [`${APP}/mcp`],
      sessionId: session,
    },
    secret: SECRET,
  });
  const ask = async (name: string, args: Record<string, unknown>) => {
    const answer = await request.post('/mcp', {
      headers: {
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2025-11-25',
        Authorization: `Bearer ${token}`,
      },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      },
    });
    expect(answer.status()).toBe(200);
    const { result } = await answer.json();
    expect(result.isError ?? false).toBe(false);
    return result.structuredContent as Record<string, unknown>;
  };

  // Even with nothing set, it waits for the creator, and the agent gets
  // no checkout.
  const asked = await ask('buy_section_pack', {
    site_id: id,
    pack: 'developer',
    request_key: 'developer-please',
  });
  expect(asked.status).toBe('waiting_for_creator');
  expect(String(asked.summary)).toMatch(
    new RegExp(`^Buy the Developer pack for .*: ${PRICE} for this page\\.`)
  );
  // The summary may say the creator pays on the checkout page, but the
  // agent never gets the checkout's address.
  expect(JSON.stringify(asked)).not.toContain(new URL(MOCK).host);
  expect(Object.keys(asked).sort()).toEqual([
    'confirm_url',
    'expires_at',
    'next',
    'request_id',
    'status',
    'summary',
    'waiting_on',
  ]);
  // Buying a pack waits on the agent's own creator (#786).
  expect(asked.waiting_on).toBe('you');

  // The creator confirms in Levuche and pays on the checkout page.
  await page.goto(String(asked.confirm_url));
  await page
    .getByRole('button', { name: 'Confirm and go to checkout' })
    .click();
  await expect(page.getByRole('heading', { name: /^Pay / })).toBeVisible();
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Thanks, the Developer pack is yours for this page.'
  );

  // What the agent reads back never holds where to pay.
  const after = await ask('get_request', { request_id: asked.request_id });
  expect(after.status).toBe('done');
  expect(after.outcome).toEqual({ checkout_started: true, pack: 'developer' });
});
