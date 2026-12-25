import { createHash } from 'node:crypto';
import { mintAgentToken } from '@buildbase/sdk/mcp';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { APP, livePage, newCreator, signInAs } from './live-page';
import { card, strip } from './site-pages';

// "Make me a site with a shop and an about page", as an AI agent does it
// (#1499): the pages it adds at /mcp are the ones the creator sees above the
// editor and on Publish. Each tool's rules are in
// src/lib/agent/page-tools.test.ts.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const ENDPOINT = `${APP}/mcp`;
// The test signing secret from e2e/e2e.env, as e2e/agent.spec.ts uses it.
const SECRET = 'e2e-agent-signing-secret-not-a-real-one-0000000000';

async function tokenFor(session: string) {
  const { token } = await mintAgentToken({
    claims: {
      id: createHash('sha256').update(session).digest('hex').slice(0, 24),
      email: 'creator@example.com',
      clientId: 'e2e-agent',
      scope: ['sites:read', 'sites:edit'],
      resource: [ENDPOINT],
      sessionId: session,
    },
    secret: SECRET,
  });
  return token;
}

let callId = 0;
async function tool(
  request: APIRequestContext,
  token: string,
  name: string,
  args: Record<string, unknown>
) {
  const answer = await request.post(ENDPOINT, {
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-11-25',
      Authorization: `Bearer ${token}`,
    },
    data: {
      jsonrpc: '2.0',
      id: ++callId,
      method: 'tools/call',
      params: { name, arguments: args },
    },
  });
  expect(answer.status(), name).toBe(200);
  const { result } = await answer.json();
  expect(
    result.isError ?? false,
    `${name}: ${JSON.stringify(result.content)}`
  ).toBe(false);
  return result.structuredContent;
}

test('an agent makes a shop and an about page, and the creator sees them (#1499)', async ({
  page,
  request,
}) => {
  test.slow();
  const session = newCreator();
  await signInAs(page, session);
  const { id } = await livePage(page, request, 'Lena Cole');
  const token = await tokenFor(session);
  const site = { site_id: id };

  const shop = await tool(request, token, 'add_page', {
    ...site,
    name: 'Shop',
    in_menu: true,
  });
  expect(shop.page).toMatchObject({ path: 'shop', in_menu: true });
  // The creator hears of the price before they get to Publish.
  expect(shop.going_live).toContain('buying them once');
  await tool(request, token, 'add_section', {
    ...site,
    path: 'shop',
    type: 'link-list',
    settings: { links: [{ label: 'Hats', href: 'https://shop.example/hats' }] },
  });
  await tool(request, token, 'add_page', {
    ...site,
    name: 'About',
    kind: 'about',
  });
  await tool(request, token, 'update_page', {
    ...site,
    path: 'about',
    name: 'My story',
    position: 1,
  });

  await page.goto(`${APP}/sites/${id}/edit`);
  await expect(strip(page).getByRole('link')).toHaveText([
    /^Home/,
    /^My story/,
    /^Shop/,
  ]);
  await expect(card(page, 'My story')).toContainText('Hidden');
  await card(page, 'Shop').click();
  await expect(page.locator('[data-editor-block]')).toHaveCount(2);

  await page.goto(`${APP}/sites/${id}/publish`);
  const changes = page.locator('[data-agent-change]');
  await expect(changes.filter({ hasText: 'Shop page: added.' })).toHaveCount(1);
  await expect(
    changes.filter({ hasText: 'My story page: added.' })
  ).toHaveCount(1);
  // Where each link goes, as for any section an agent adds.
  await expect(page.locator('[data-agent-link]')).toContainText([
    'https://shop.example/hats',
  ]);

  // Taken off again: gone from the editor, and nothing left to say of it.
  await tool(request, token, 'remove_page', { ...site, path: 'about' });
  await page.reload();
  await expect(
    changes.filter({ hasText: 'My story page: added.' })
  ).toHaveCount(0);
});
