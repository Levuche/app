import { createHash, createHmac } from 'node:crypto';
import { mintAgentToken } from '@buildbase/sdk/mcp';
import {
  expect,
  type APIRequestContext,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';

// AI agents at /mcp (docs/AGENTS.md), against a local build: the sign-in
// documents, the token check, and the tools acting as the creator behind
// a stand-in Buildbase session (e2e/mock-buildbase.mjs). No browser: these
// are API calls, so they run once, in the desktop project.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and the test signing secret'
);
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop', 'API only: runs once');
});

// The same values are in e2e/e2e.env.
const APP = 'http://localhost:3100';
const ENDPOINT = `${APP}/mcp`;
/** The Levuche team's own server (docs/AGENTS.md). */
const TEAM_ENDPOINT = `${APP}/mcp-team`;
const SECRET = 'e2e-agent-signing-secret-not-a-real-one-0000000000';
const CLIENT_SECRET = 'e2e-agent-client-secret';
/**
 * The creator the stand-in Buildbase signs in for an `e2e-*` session
 * (creator() in e2e/mock-buildbase.mjs): a token names the same person the
 * page's session does, so the creator sees what their agent asked.
 */
const creatorOf = (session: string) =>
  createHash('sha256').update(session).digest('hex').slice(0, 24);

/** A call as Buildbase signs it: an HS256 JWT with the agent client's secret. */
function fromBuildbase(claims: Record<string, unknown>) {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({
    iat: now,
    exp: now + 60,
    ...claims,
  })}`;
  const signature = createHmac('sha256', CLIENT_SECRET)
    .update(body)
    .digest('base64url');
  return { Authorization: `Bearer ${body}.${signature}` };
}

/** A grant as Buildbase sends it to the token route. */
const grant = (sessionId: string, more: Record<string, unknown> = {}) => ({
  id: creatorOf(sessionId),
  email: 'creator@example.com',
  clientId: 'e2e-agent',
  scope: ['sites:read'],
  resource: [ENDPOINT],
  sessionId,
  ...more,
});

/** A token as the app's token route would mint it for this session. */
async function tokenFor(
  sessionId: string,
  {
    resource = ENDPOINT,
    scope = ['sites:read'],
    // null mints a token that names no agent (undefined would take the default).
    clientId = 'e2e-agent' as string | null,
  } = {}
) {
  const { token } = await mintAgentToken({
    claims: grant(sessionId, {
      scope,
      resource: [resource],
      clientId: clientId ?? undefined,
    }),
    secret: SECRET,
  });
  return token;
}

let id = 0;
/** One JSON-RPC call to /mcp, or to the server at `path`. */
const call = (
  request: APIRequestContext,
  method: string,
  params: Record<string, unknown>,
  token?: string,
  path = '/mcp'
) =>
  request.post(path, {
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-11-25',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    data: { jsonrpc: '2.0', id: ++id, method, params },
  });

test('the sign-in document names /mcp and its permissions', async ({
  request,
}) => {
  const answer = await request.get('/.well-known/oauth-protected-resource/mcp');
  expect(answer.status()).toBe(200);
  const metadata = await answer.json();
  expect(metadata.resource).toBe(ENDPOINT);
  expect(metadata.scopes_supported).toEqual(
    expect.arrayContaining(['sites:read', 'sites:edit'])
  );
});

test('the home page leads an agent to every discovery document', async ({
  request,
}) => {
  const home = await request.get('/');
  expect(home.status()).toBe(200);
  const links = [
    ...(home.headers()['link'] ?? '').matchAll(/<([^>]+)>;\s*rel="([^"]+)"/g),
  ].map(([, href, rel]) => ({ href, rel }));
  expect(links.map((link) => link.rel)).toEqual(
    expect.arrayContaining([
      'agent',
      'service-doc',
      'llms-txt',
      'sitemap',
      'api-catalog',
      'agent-skills',
      'mcp-server',
      'oauth-protected-resource',
      'describedby',
    ])
  );
  for (const { href, rel } of links) {
    // Buildbase serves its own sign-in document; the stand-in server has
    // none, so the app's copy of it answers 404 here.
    if (rel === 'oauth-authorization-server') continue;
    expect((await request.get(href)).status(), href).toBe(200);
  }
});

test('pages register WebMCP tools for an agent in the browser', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const names: string[] = [];
    (window as unknown as { webMcpNames: string[] }).webMcpNames = names;
    Object.defineProperty(document, 'modelContext', {
      value: {
        registerTool: (tool: { name: string }) => {
          names.push(tool.name);
          return Promise.resolve();
        },
      },
    });
  });
  await page.goto('/');
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { webMcpNames: string[] }).webMcpNames
      )
    )
    .toEqual(
      expect.arrayContaining([
        'get_levuche_mcp_server',
        'read_levuche_agent_guide',
        'open_levuche_sign_in',
      ])
    );
});

test('the discovery documents say what the server is and how to sign in', async ({
  request,
}) => {
  const markdown = await request.get('/', {
    headers: { Accept: 'text/markdown' },
  });
  expect(markdown.status()).toBe(200);
  expect(markdown.headers()['content-type']).toContain('text/markdown');
  expect(await markdown.text()).toContain('# Sign in to Levuche');

  expect(await (await request.get('/llms.txt')).text()).toContain(
    `[MCP server](${ENDPOINT})`
  );
  expect(await (await request.get('/auth.md')).text()).toMatch(
    /^# Levuche auth\.md$/m
  );
  expect(await (await request.get('/.well-known/security.txt')).text()).toMatch(
    /^Contact: https:\/\/github\.com\/Levuche\/app\/security\/advisories\/new$/m
  );
  expect(await (await request.get('/sitemap.xml')).text()).toContain(
    `<loc>${APP}/llms.txt</loc>`
  );

  const card = await (
    await request.get('/.well-known/mcp/server-card.json')
  ).json();
  expect(card.serverInfo?.name ?? card.name).toBe('levuche');
  const skills = await (
    await request.get('/.well-known/agent-skills/index.json')
  ).json();
  expect(JSON.stringify(skills)).toContain('levuche-page');
  expect(
    await (
      await request.get('/.well-known/agent-skills/levuche-page/SKILL.md')
    ).text()
  ).toContain('name: levuche-page');

  // No A2A card or personal-agent manifest: the app has no agent of its own.
  for (const path of [
    '/.well-known/agent-card.json',
    '/.well-known/poppy.json',
    '/.well-known/anything-else',
  ]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test('an MCP client posting to /mcp/ reaches the server, not a redirect', async ({
  request,
}) => {
  const answer = await request.post('/mcp/', {
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
    },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    maxRedirects: 0,
  });
  expect(answer.status()).toBe(401);
  const team = await call(request, 'tools/list', {}, undefined, '/mcp-team/');
  expect(team.status()).toBe(401);
  // Every other address ending in / still goes to the one without.
  const help = await request.get('/help/', { maxRedirects: 0 });
  expect(help.status()).toBe(308);
  expect(help.headers()['location']).toMatch(/\/help$/);
});

test('without a token, /mcp asks the agent to sign in', async ({ request }) => {
  const answer = await call(request, 'tools/list', {});
  expect(answer.status()).toBe(401);
  expect(answer.headers()['www-authenticate']).toContain(
    'resource_metadata="http://localhost:3100/.well-known/oauth-protected-resource/mcp"'
  );
});

test('a token for another address is refused', async ({ request }) => {
  const token = await tokenFor('e2e-agent-1', {
    resource: 'https://elsewhere.example/mcp',
  });
  expect((await call(request, 'tools/list', {}, token)).status()).toBe(401);
});

test('the public tool list matches what the server serves, without signing in', async ({
  request,
}) => {
  const listed = await request.get('/api/agent/tools');
  expect(listed.status()).toBe(200);
  expect(listed.headers()['access-control-allow-origin']).toBe('*');
  const catalog = (await listed.json()) as {
    mcp_url: string;
    tools: { name: string; input_schema: { type: string } }[];
    prompts: { name: string }[];
  };
  expect(catalog.mcp_url).toMatch(/\/mcp$/);
  const token = await tokenFor('e2e-agent-2');
  const served = (
    (await (await call(request, 'tools/list', {}, token)).json()).result
      .tools as { name: string }[]
  ).map((tool) => tool.name);
  expect(catalog.tools.map((tool) => tool.name).sort()).toEqual(
    [...served].sort()
  );
  expect(
    catalog.tools.every((tool) => tool.input_schema.type === 'object')
  ).toBe(true);
  expect(catalog.prompts.map((prompt) => prompt.name)).toContain(
    'build_my_page'
  );
});

test('the team’s own tools are not on /mcp: not listed, and unknown by name', async ({
  request,
}) => {
  // Even for someone on the team: the list is the same for every account.
  for (const session of ['e2e-agent-2', 'e2e-staff']) {
    const token = await tokenFor(session, {
      scope: ['sites:read', 'sites:edit'],
    });
    const listed = await call(request, 'tools/list', {}, token);
    const names = (
      (await listed.json()).result.tools as { name: string }[]
    ).map((tool) => tool.name);
    for (const name of [
      'find_lead',
      'make_showcase',
      'list_showcase_stories',
    ]) {
      expect(names).not.toContain(name);
      const answer = await call(
        request,
        'tools/call',
        { name, arguments: {} },
        token
      );
      expect((await answer.json()).error?.message).toContain('Unknown tool');
    }
  }
});

test('/mcp-team is for the Levuche team: its own sign-in, and nobody else gets in', async ({
  request,
}) => {
  const list = (token?: string) =>
    call(request, 'tools/list', {}, token, '/mcp-team');
  const signedOut = await list();
  expect(signedOut.status()).toBe(401);
  expect(signedOut.headers()['www-authenticate']).toContain(
    'resource_metadata="http://localhost:3100/.well-known/oauth-protected-resource/mcp-team"'
  );
  const document = await request.get(
    '/.well-known/oauth-protected-resource/mcp-team'
  );
  expect(document.status()).toBe(200);
  expect((await document.json()).resource).toBe(TEAM_ENDPOINT);

  // A creator, though their token is for this address.
  const creator = await tokenFor('e2e-agent-2', { resource: TEAM_ENDPOINT });
  expect((await list(creator)).status()).toBe(401);
  // Someone on the team with a token for /mcp, and the other way round.
  const forPublic = await tokenFor('e2e-staff');
  expect((await list(forPublic)).status()).toBe(401);
  const staff = await tokenFor('e2e-staff', { resource: TEAM_ENDPOINT });
  expect((await call(request, 'tools/list', {}, staff)).status()).toBe(401);

  const answer = await list(staff);
  expect(answer.status()).toBe(200);
  const names = ((await answer.json()).result.tools as { name: string }[]).map(
    (tool) => tool.name
  );
  expect(names).toEqual(
    expect.arrayContaining([
      'list_sites',
      'add_section',
      'find_lead',
      'make_showcase',
      'list_showcase_stories',
    ])
  );
  const leads = await call(
    request,
    'tools/call',
    { name: 'list_leads', arguments: {} },
    staff,
    '/mcp-team'
  );
  expect(leads.status()).toBe(200);
  expect((await leads.json()).result.isError ?? false).toBe(false);

  // No public document names it.
  for (const path of [
    '/llms.txt',
    '/auth.md',
    '/index.md',
    '/robots.txt',
    '/api/agent/tools',
    '/.well-known/mcp/server-card.json',
    '/.well-known/mcp.json',
    '/.well-known/ai-catalog.json',
    '/.well-known/api-catalog',
  ])
    expect(await (await request.get(path)).text(), path).not.toContain(
      'mcp-team'
    );
});

test("an agent lists its tools and the creator's pages", async ({
  request,
}) => {
  const token = await tokenFor('e2e-agent-2');
  const tools = await call(request, 'tools/list', {}, token);
  expect(tools.status()).toBe(200);
  const served = (await tools.json()).result.tools as {
    name: string;
    description?: string;
    inputSchema?: { properties?: Record<string, unknown> };
  }[];
  const names = served.map((tool) => tool.name);
  // Each tool once, in the words the public list shows, Buildbase's own
  // get_user_profile included.
  const listedPublicly = (await (await request.get('/api/agent/tools')).json())
    .tools as { name: string; description: string }[];
  expect(
    served.map(({ name, description }) => `${name}: ${description}`).sort()
  ).toEqual(
    listedPublicly
      .map(({ name, description }) => `${name}: ${description}`)
      .sort()
  );
  const profile = await call(
    request,
    'tools/call',
    { name: 'get_user_profile', arguments: {} },
    token
  );
  expect(profile.status()).toBe(200);
  expect((await profile.json()).result.isError ?? false).toBe(false);
  expect(names).toEqual(
    expect.arrayContaining([
      'list_sites',
      'get_page',
      'list_pages',
      'add_page',
      'copy_page',
      'update_page',
      'remove_page',
      'put_back_page',
      'list_sections',
      'get_section_schema',
      'get_section_catalog',
      'add_section',
      'update_section',
      'remove_section',
      'reorder_sections',
      'upload_picture',
      'read_link_card',
      'list_versions',
      'list_short_links',
      'get_page_stats',
      'get_design',
      'list_fonts',
      'set_design',
      'upload_font',
      'remove_font',
      'set_page_layout',
      'arrange_sections',
      'set_sharing',
      'check_custom_css',
      'list_policies',
      'get_policy',
      'create_policy',
      'update_policy',
      'discard_policy_draft',
      'list_draft_changes',
      'discard_draft_changes',
      'put_back_discarded_changes',
      'remove_policy',
      'set_policy_link',
      'set_footer',
      'publish_site',
      'get_user_profile',
    ])
  );
  // Buildbase's own publish and delete tools are never served.
  expect(names).not.toContain('publish');
  expect(names).not.toContain('delete_workspace');
  // What makes something live is a held tool: it takes a request_key and
  // waits for the creator's Confirm in Levuche unless they chose otherwise.
  for (const name of ['publish_draft', 'publish_policy', 'create_short_link']) {
    const tool = served.find((entry) => entry.name === name);
    expect(tool?.inputSchema?.properties).toHaveProperty('request_key');
  }

  const listed = await call(
    request,
    'tools/call',
    { name: 'list_sites', arguments: {} },
    token
  );
  expect(listed.status()).toBe(200);
  const result = (await listed.json()).result;
  expect(result.isError ?? false).toBe(false);
  expect(result.structuredContent).toEqual({ sites: [] });
});

test('an agent gets the build_my_page prompt with the creator’s words', async ({
  request,
}) => {
  const token = await tokenFor('e2e-agent-9');
  const listed = await call(request, 'prompts/list', {}, token);
  expect(listed.status()).toBe(200);
  const names = (
    (await listed.json()).result.prompts as { name: string }[]
  ).map((prompt) => prompt.name);
  expect(names).toContain('build_my_page');
  const got = await call(
    request,
    'prompts/get',
    { name: 'build_my_page', arguments: { about: 'A page for my band.' } },
    token
  );
  expect(got.status()).toBe(200);
  const text = (await got.json()).result.messages[0].content.text;
  expect(text).toContain('A page for my band.');
  expect(text).toContain('publish_site');
});

test("a tool needing a permission the agent wasn't given asks for it", async ({
  request,
}) => {
  const token = await tokenFor('e2e-agent-3', { scope: [] });
  const answer = await call(
    request,
    'tools/call',
    { name: 'list_sites', arguments: {} },
    token
  );
  expect(answer.status()).toBe(403);
  expect(answer.headers()['www-authenticate']).toContain('insufficient_scope');
});

test('only Buildbase can ask for a token or end one', async ({ request }) => {
  for (const path of ['/api/agent/token', '/api/agent/token/revoke']) {
    const answer = await request.post(path, {
      headers: { Authorization: 'Bearer not-buildbase' },
      data: {},
    });
    expect(answer.status()).toBe(401);
  }
});

test('a token that names no agent is refused, since it could not be ended', async ({
  request,
}) => {
  const token = await tokenFor('e2e-agent-4', { clientId: null });
  expect((await call(request, 'tools/list', {}, token)).status()).toBe(401);
});

test('Buildbase mints a token, and disconnecting the agent ends it', async ({
  request,
}) => {
  const minted = await request.post('/api/agent/token', {
    headers: fromBuildbase(grant('e2e-agent-5', { clientId: 'e2e-agent-5' })),
    data: {},
  });
  expect(minted.status()).toBe(200);
  const { success, token } = await minted.json();
  expect(success).toBe(true);
  expect((await call(request, 'tools/list', {}, token)).status()).toBe(200);

  const revoked = await request.post('/api/agent/token/revoke', {
    headers: fromBuildbase({
      userId: creatorOf('e2e-agent-5'),
      clientId: 'e2e-agent-5',
      reason: 'user_disconnected',
    }),
    data: {},
  });
  expect(revoked.status()).toBe(200);
  expect((await call(request, 'tools/list', {}, token)).status()).toBe(401);
});

test('the token route refuses a revoke call and a grant with no agent', async ({
  request,
}) => {
  for (const claims of [
    {
      userId: creatorOf('e2e-agent-x'),
      clientId: 'e2e-agent',
      reason: 'token_revoked',
    },
    grant('e2e-agent-6', { clientId: undefined }),
    grant('e2e-agent-7', { blocked: true }),
  ]) {
    const answer = await request.post('/api/agent/token', {
      headers: fromBuildbase(claims),
      data: {},
    });
    expect(answer.status()).toBe(403);
    expect((await answer.json()).token).toBe('');
  }
});

test('a guest is told to save their page before connecting an agent', async ({
  request,
}) => {
  for (const more of [
    { isAnonymous: true },
    { email: 'g-12ab@anonymous.invalid' },
  ]) {
    const answer = await request.post('/api/agent/token', {
      headers: fromBuildbase(grant('e2e-guest-agent', more)),
      data: {},
    });
    expect(answer.status()).toBe(403);
    const body = await answer.json();
    expect(body.token).toBe('');
    expect(body.message).toBe(
      'Save your page first, then connect an AI assistant.'
    );
  }
});

test('a revoke call that names no agent is refused', async ({ request }) => {
  const answer = await request.post('/api/agent/token/revoke', {
    headers: fromBuildbase({ userId: creatorOf('e2e-agent-x'), reason: 'x' }),
    data: {},
  });
  expect(answer.status()).toBe(400);
});

test('an agent reads what a section takes, and changing a draft needs sites:edit', async ({
  request,
}) => {
  const token = await tokenFor('e2e-agent-8');
  const schema = await call(
    request,
    'tools/call',
    { name: 'get_section_schema', arguments: { type: 'section-heading' } },
    token
  );
  expect(schema.status()).toBe(200);
  const result = (await schema.json()).result;
  expect(result.isError ?? false).toBe(false);
  expect(result.structuredContent.settings.required).toEqual(['title']);

  const add = await call(
    request,
    'tools/call',
    {
      name: 'add_section',
      arguments: { site_id: 'a'.repeat(24), type: 'section-heading' },
    },
    token
  );
  expect(add.status()).toBe(403);
  expect(add.headers()['www-authenticate']).toContain('insufficient_scope');
});

/** A tool call's answer: its structured content, or the test fails. */
async function tool(
  request: APIRequestContext,
  token: string,
  name: string,
  args: Record<string, unknown>
) {
  const answer = await call(
    request,
    'tools/call',
    { name, arguments: args },
    token
  );
  expect(answer.status()).toBe(200);
  const { result } = await answer.json();
  expect(result.isError ?? false).toBe(false);
  return result.structuredContent;
}

/** A creator signed in at the app, with a new page that is bought. */
async function boughtSite(
  page: Page,
  request: APIRequestContext,
  session: string
) {
  await page
    .context()
    .addCookies([{ name: 'bb-session-id-testtest', value: session, url: APP }]);
  await page.goto('/new');
  await page.getByLabel('Page name').fill('Agent made');
  await page
    .getByLabel('Address')
    .fill(`a-${createHmac('sha256', session).digest('hex').slice(0, 8)}`);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const siteId = page.url().split('/sites/')[1].split('/')[0];
  const paid = await request.post('http://localhost:3101/e2e/paid', {
    data: { workspaceId: siteId },
  });
  expect(paid.ok()).toBe(true);
  return siteId;
}

test('an agent reads the page’s stats, the same numbers as the Stats tab (#463)', async ({
  page,
  request,
}) => {
  const session = `e2e-agent-stats-${Date.now()}`;
  const siteId = await boughtSite(page, request, session);
  // The page's own id, which its stats are kept under.
  const [{ id }] = d1<{ id: string }>(
    `SELECT id FROM sites WHERE workspace_id = '${siteId}'`
  );
  const blobs = (channel: string) => {
    const all = Array.from({ length: 20 }, () => '');
    Object.assign(all, { 0: 'view', 1: '/', 3: 'phone', 11: channel, 19: '2' });
    return all;
  };
  // This moment: today in every time zone, as the screen's days are in the one
  // this computer is in (#689).
  const at = new Date().toISOString();
  const loaded = await request.post('http://localhost:3101/e2e/stats', {
    data: {
      points: ['instagram', 'instagram', 'search'].map((channel) => ({
        timestamp: at,
        index1: id,
        dataset: 'levuche_page_stats_e2e',
        blobs: blobs(channel),
      })),
    },
  });
  expect(loaded.ok()).toBe(true);

  const token = await tokenFor(session, { scope: ['sites:read'] });
  const stats = await tool(request, token, 'get_page_stats', {
    site_id: siteId,
    range: 7,
  });
  expect(stats.totals.views).toBe(3);
  expect(stats.channels[0]).toEqual({
    value: 'instagram',
    name: 'Instagram',
    count: 2,
  });
  // The creator's Stats tab says the same.
  await page.goto(`/sites/${siteId}/stats?range=7`);
  await expect(
    page.locator('[data-stats-top] [data-stat="views"] [data-value]')
  ).toHaveText('3');

  // Someone else's agent gets nothing.
  const stranger = await tokenFor(`e2e-agent-stats-other-${Date.now()}`, {
    scope: ['sites:read'],
  });
  const refused = await call(
    request,
    'tools/call',
    { name: 'get_page_stats', arguments: { site_id: siteId } },
    stranger
  );
  expect((await refused.json()).result.isError).toBe(true);
});

test('the creator looks over what an agent changed before it goes live', async ({
  page,
  request,
}) => {
  const session = `e2e-agent-publish-${Date.now()}`;
  const siteId = await boughtSite(page, request, session);
  const token = await tokenFor(session, {
    scope: ['sites:read', 'sites:edit'],
  });

  // The agent clears what needs a fix, adds a link, and asks to publish.
  const ready = await tool(request, token, 'publish_site', { site_id: siteId });
  for (const fix of ready.needs_fixing)
    if (fix.section_id)
      await tool(request, token, 'remove_section', {
        site_id: siteId,
        section_id: fix.section_id,
      });
  const { section } = await tool(request, token, 'add_section', {
    site_id: siteId,
    type: 'link-list',
    settings: { links: [{ label: 'Shop', href: 'https://shop.example/maya' }] },
  });
  const asked = await tool(request, token, 'publish_site', { site_id: siteId });
  expect(asked.needs_fixing).toEqual([]);
  expect(asked.has_unpublished_changes).toBe(true);
  expect((await page.goto(`/sites/${siteId}/edit`))?.ok()).toBe(true);

  // The editor's sheet sends the creator to look the changes over.
  await page.locator('[data-open-publish]').click();
  await page.getByRole('link', { name: 'Look over the changes' }).click();
  await expect(page).toHaveURL(new URL(asked.publish_url).pathname);
  const list = page.getByRole('region', { name: 'Changed by an AI assistant' });
  await expect(list).toContainText('Goes to https://shop.example/maya');

  // A change after the list was shown stops the publish.
  await tool(request, token, 'update_section', {
    site_id: siteId,
    section_id: section.section_id,
    settings: { links: [{ label: 'Shop', href: 'https://shop.example/new' }] },
  });
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.waitForURL(/[?&]done=agent-changed/);
  await expect(page.getByText('nothing was published')).toBeVisible();
  await expect(list).toContainText('Goes to https://shop.example/new');

  // Looked over again, it goes live, and the list starts over.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.waitForURL(/[?&]done=published-1/);
  await expect(list).toHaveCount(0);
});

test('an agent discards part of the draft; the creator sees it, and can put it back (#1083)', async ({
  page,
  request,
}) => {
  const session = `e2e-agent-discard-${Date.now()}`;
  const siteId = await boughtSite(page, request, session);
  const site = { site_id: siteId };
  const token = await tokenFor(session, {
    scope: ['sites:read', 'sites:edit'],
  });

  // Nothing live yet: nothing to go back to.
  const early = await tool(request, token, 'list_draft_changes', site);
  expect(early.changes).toEqual([]);
  expect(early.note).toContain('Nothing is live yet');

  // The agent clears what needs a fix, and the creator publishes version 1.
  const ready = await tool(request, token, 'publish_site', site);
  for (const fix of ready.needs_fixing)
    if (fix.section_id)
      await tool(request, token, 'remove_section', {
        site_id: siteId,
        section_id: fix.section_id,
      });
  await page.goto(`/sites/${siteId}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.waitForURL(/[?&]done=published-1/);

  // Two changes since: a section added, and the design.
  const { section } = await tool(request, token, 'add_section', {
    site_id: siteId,
    type: 'section-heading',
    settings: { title: 'Only testing' },
  });
  await tool(request, token, 'set_design', { site_id: siteId, look: 'soft' });
  const listed = await tool(request, token, 'list_draft_changes', site);
  expect(
    listed.changes.map((one: { change_key: string }) => one.change_key).sort()
  ).toEqual([`block:${section.section_id}`, 'design'].sort());
  expect(listed.can_put_back).toBeNull();

  // The creator has the Publish screen open on both.
  await page.goto(`/sites/${siteId}/publish`);
  const changes = page.locator('[data-what-changed]');
  const design = changes.locator('li[data-change="design"]');
  const added = changes.locator('li[data-change="section-added"]');
  await expect(design).toHaveCount(1);
  await expect(added).toHaveCount(1);

  // A read-only agent can list, and can't discard.
  const reader = await tokenFor(session, { scope: ['sites:read'] });
  expect(
    (await tool(request, reader, 'list_draft_changes', site)).changes
  ).toHaveLength(2);
  const refused = await call(
    request,
    'tools/call',
    {
      name: 'discard_draft_changes',
      arguments: { ...site, seen: listed.seen, change_keys: ['design'] },
    },
    reader
  );
  expect(refused.status()).toBe(403);

  // Leaving the parts out never means all of them.
  const vague = await call(
    request,
    'tools/call',
    {
      name: 'discard_draft_changes',
      arguments: { ...site, seen: listed.seen },
    },
    token
  );
  expect((await vague.json()).result.isError).toBe(true);

  // The agent discards the design alone.
  const done = await tool(request, token, 'discard_draft_changes', {
    ...site,
    seen: listed.seen,
    change_keys: ['design'],
  });
  expect(done.discarded).toHaveLength(1);
  expect(done.still_changed).toBe(1);

  // What it read before is stale now: nothing more is discarded on it.
  const stale = await call(
    request,
    'tools/call',
    {
      name: 'discard_draft_changes',
      arguments: { ...site, seen: listed.seen, all: true },
    },
    token
  );
  expect((await stale.json()).result.isError).toBe(true);

  // The screen drawn before the discard publishes nothing, and says who
  // discarded what.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.waitForURL(/[?&]done=agent-changed/);
  await expect(page.getByText('nothing was published')).toBeVisible();
  await expect(page.locator('[data-discarded-changes]')).toContainText(
    'An AI assistant you connected discarded the design'
  );
  await expect(design).toHaveCount(0);
  await expect(added).toHaveCount(1);

  // The creator puts it back, and the agent reads the draft as it was.
  await page.getByRole('button', { name: 'Put the changes back' }).click();
  await expect(
    page.getByText('Your changes are back in your draft.')
  ).toBeVisible();
  await expect(design).toHaveCount(1);
  const again = await tool(request, token, 'list_draft_changes', site);
  expect(again.changes).toHaveLength(2);
  expect(again.can_put_back).toBeNull();

  // All of it, asked for in so many words, and put back by the agent.
  const all = await tool(request, token, 'discard_draft_changes', {
    ...site,
    seen: again.seen,
    all: true,
  });
  expect(all.still_changed).toBe(0);
  const none = await tool(request, token, 'list_draft_changes', site);
  expect(none.changes).toEqual([]);
  expect(none.can_put_back.by_agent).toBe(true);
  await page.goto(`/sites/${siteId}/publish`);
  await expect(page.locator('[data-discarded-changes]')).toContainText(
    'An AI assistant you connected discarded'
  );
  const back = await tool(request, token, 'put_back_discarded_changes', site);
  expect(back.put_back).toBeTruthy();
  expect(
    (await tool(request, token, 'list_draft_changes', site)).changes
  ).toHaveLength(2);
});

test('an agent asks to publish, and the creator confirms it in Levuche', async ({
  page,
  request,
}) => {
  const session = `e2e-agent-confirm-${Date.now()}`;
  const siteId = await boughtSite(page, request, session);
  const site = { site_id: siteId };

  // Without the live page permission, the call asks the agent to get it.
  const drafts = await tokenFor(session, {
    scope: ['sites:read', 'sites:edit'],
  });
  const refused = await call(
    request,
    'tools/call',
    { name: 'publish_draft', arguments: { ...site, request_key: 'nope' } },
    drafts
  );
  expect(refused.status()).toBe(403);
  expect(refused.headers()['www-authenticate']).toContain('sites:live');

  const token = await tokenFor(session, {
    scope: ['sites:read', 'sites:edit', 'sites:live'],
  });
  const ready = await tool(request, token, 'publish_site', site);
  for (const fix of ready.needs_fixing)
    if (fix.section_id)
      await tool(request, token, 'remove_section', {
        ...site,
        section_id: fix.section_id,
      });
  await tool(request, token, 'add_section', {
    ...site,
    type: 'link-list',
    settings: { links: [{ label: 'Shop', href: 'https://shop.example/maya' }] },
  });

  // By default it only asks: nothing goes live until the creator confirms.
  const asked = await tool(request, token, 'publish_draft', {
    ...site,
    request_key: 'publish-1',
  });
  expect(asked.status).toBe('waiting_for_creator');
  expect(asked.confirm_url).toMatch(/\/agents\/requests\/[0-9a-f]{32}$/);
  const { sites } = await tool(request, token, 'list_sites', {});
  expect(
    sites.find((one: { site_id: string }) => one.site_id === siteId).status
  ).not.toBe('live');

  expect(asked.waiting_on).toBe('you');

  // It waits where the creator works (#786): the page's overview counts it,
  // and the Publish screen lists it, each with a link to look it over.
  await page.goto(`/sites/${siteId}`);
  const waiting = page.locator('#agent-requests');
  await expect(waiting).toContainText(
    '1 request from an AI assistant waits for you'
  );
  await expect(waiting).toContainText('Waiting for you');
  await expectNoA11yViolations(page);
  await page.goto(`/sites/${siteId}/publish`);
  await expect(page.locator('#publish-requests')).toContainText('levuche.page');
  await page
    .locator('#publish-requests')
    .getByRole('link', { name: 'Look it over' })
    .click();
  await expect(page).toHaveURL(new URL(asked.confirm_url).pathname);
  await expect(
    page.getByRole('heading', { level: 1, name: 'An AI assistant asks' })
  ).toBeVisible();
  await expect(page.locator('[data-request-waiting]')).toHaveText(
    'Waiting for you'
  );
  await expect(page.locator('[data-request-summary]')).toContainText(
    'levuche.page'
  );
  await expect(
    page.getByText('Goes to https://shop.example/maya')
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.locator('[data-request-status]')).toContainText(
    'Version 1 is live'
  );

  // The agent sees what came of it, and the same key never runs again.
  const after = await tool(request, token, 'get_request', {
    request_id: asked.request_id,
  });
  expect(after.status).toBe('done');
  const again = await tool(request, token, 'publish_draft', {
    ...site,
    request_key: 'publish-1',
  });
  expect(again.status).toBe('done');
  expect(again.request_id).toBe(asked.request_id);

  // It's on the creator's AI agents screen.
  await page.goto('/agents');
  await expect(page.locator('[data-agent-requests]')).toContainText('Done');
  // Once decided, it no longer waits anywhere.
  await expect(page.locator('#agents-waiting')).toHaveCount(0);
  await page.goto(`/sites/${siteId}`);
  await expect(page.locator('#agent-requests')).toHaveCount(0);
});

test('an agent builds a whole page, and the creator publishes it', async ({
  page,
  request,
}) => {
  const session = `e2e-agent-build-${Date.now()}`;
  const siteId = await boughtSite(page, request, session);
  const token = await tokenFor(session, {
    scope: ['sites:read', 'sites:edit'],
  });
  const site = { site_id: siteId };

  // Sections: what's there needing a fix goes, then new ones in order.
  const ready = await tool(request, token, 'publish_site', site);
  for (const fix of ready.needs_fixing)
    if (fix.section_id)
      await tool(request, token, 'remove_section', {
        ...site,
        section_id: fix.section_id,
      });
  const links = await tool(request, token, 'add_section', {
    ...site,
    type: 'link-list',
    settings: { links: [{ label: 'Shop', href: 'https://shop.example/maya' }] },
  });
  const heading = await tool(request, token, 'add_section', {
    ...site,
    type: 'section-heading',
    settings: { title: 'Find me', detail: 'Draft words' },
  });
  await tool(request, token, 'update_section', {
    ...site,
    section_id: heading.section.section_id,
    settings: { detail: null },
  });
  const { sections } = await tool(request, token, 'get_page', site);
  const ids = sections.map((one: { id: string }) => one.id);
  const order = [
    ...ids.filter((one: string) => one !== links.section.section_id),
    links.section.section_id,
  ];
  await tool(request, token, 'reorder_sections', {
    ...site,
    section_ids: order,
  });

  // The design, layout, search words and policies.
  const { choices } = await tool(request, token, 'get_design', site);
  expect(choices.fonts.length).toBeGreaterThan(0);
  await tool(request, token, 'set_design', {
    ...site,
    look: 'night',
    font: 'rounded',
    background: 'glow',
  });
  // A page too narrow for a computer's layout says so (#534).
  const narrow = await tool(request, token, 'set_design', {
    ...site,
    page_width: 800,
  });
  expect(narrow.width_note).toMatch(/tablet arrangement/);
  const usual = await tool(request, token, 'set_design', {
    ...site,
    page_width: null,
  });
  expect(usual.width_note).toBeUndefined();
  // Where a section sits on a computer (#533), as Arrange saves it.
  const arranged = await tool(request, token, 'arrange_sections', {
    ...site,
    screen: 'desktop',
    places: [{ section_id: links.section.section_id, x: 4, y: 0, w: 6, h: 3 }],
  });
  expect(
    arranged.arrangement.find(
      (place: { section_id: string }) =>
        place.section_id === links.section.section_id
    )
  ).toMatchObject({ x: 4, w: 6 });
  const arrangedPage = await tool(request, token, 'get_page', site);
  expect(Object.keys(arrangedPage.arrangements)).toEqual(['desktop']);
  // A section's own form sets how small it may be (ui 0.18.0): a map as a
  // tile fits a small square where a map card is kept wider.
  const tile = await tool(request, token, 'add_section', {
    ...site,
    type: 'map-card',
    settings: { place: 'Leeds', form: 'tile' },
  });
  const card = await tool(request, token, 'add_section', {
    ...site,
    type: 'map-card',
    settings: { place: 'York' },
  });
  const small = await tool(request, token, 'arrange_sections', {
    ...site,
    screen: 'desktop',
    places: [
      { section_id: tile.section.section_id, x: 0, y: 0, w: 2, h: 3 },
      { section_id: card.section.section_id, x: 2, y: 0, w: 2, h: 3 },
    ],
  });
  const widthOf = (id: string) =>
    small.arrangement.find(
      (place: { section_id: string }) => place.section_id === id
    ).w;
  expect(widthOf(tile.section.section_id)).toBe(2);
  expect(widthOf(card.section.section_id)).toBeGreaterThan(2);
  for (const added of [tile, card])
    await tool(request, token, 'remove_section', {
      ...site,
      section_id: added.section.section_id,
    });
  await tool(request, token, 'set_page_layout', { ...site, layout: 'column' });
  await tool(request, token, 'set_sharing', {
    ...site,
    title: 'Maya makes pots',
    description: 'Hand-thrown pots from Leeds.',
  });
  const privacy = await tool(request, token, 'create_policy', {
    ...site,
    kind: 'privacy',
    body: '## Who runs this page\nMaya, Leeds.',
  });
  await tool(request, token, 'update_policy', {
    ...site,
    policy_id: privacy.policy_id,
    description: 'How I use your email address.',
  });
  await tool(request, token, 'set_policy_link', {
    ...site,
    kind: 'terms',
    href: 'https://shop.example/terms',
  });
  // The footer is its own line, not the policy links' (app#1171).
  await tool(request, token, 'set_footer', {
    ...site,
    credits: 'Photos by Ana',
  });
  const read = await tool(request, token, 'get_page', site);
  expect(read.sections.map((one: { id: string }) => one.id)).toEqual(order);

  // The creator sees every change and publishes it.
  const asked = await tool(request, token, 'publish_site', site);
  expect(asked.needs_fixing).toEqual([]);
  await page.goto(new URL(asked.publish_url).pathname);
  const list = page.getByRole('region', { name: 'Changed by an AI assistant' });
  for (const line of [
    'Design: changed.',
    'Search and sharing, and link tagging: changed.',
    'Policy links: changed.',
    'Footer: changed.',
    'layout on bigger screens changed.',
    'Goes to https://shop.example/maya',
  ])
    await expect(list).toContainText(line);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.waitForURL(/[?&]done=published-1/);
  const after = await tool(request, token, 'list_sites', {});
  expect(
    after.sites.find((one: { site_id: string }) => one.site_id === siteId)
      ?.has_unpublished_changes
  ).toBe(false);
});

test('an agent adds Featured product, never on sale, and can’t put it on sale', async ({
  page,
  request,
}) => {
  const NOTE = 'Not on sale yet · added by your assistant';
  const session = `e2e-agent-selling-${Date.now()}`;
  const siteId = await boughtSite(page, request, session);
  const token = await tokenFor(session, {
    scope: ['sites:read', 'sites:edit', 'sites:live'],
  });
  const site = { site_id: siteId };

  // Every page may sell: listed as the editor lists it, and added as not
  // on sale.
  const { selling_sections } = await tool(request, token, 'list_sections', {
    ...site,
  });
  expect(selling_sections).toEqual([
    expect.objectContaining({ type: 'featured-pack', can_add: true }),
    expect.objectContaining({ type: 'pack-row', can_add: true }),
    expect.objectContaining({ type: 'lead-magnet', can_add: true }),
    expect.objectContaining({ type: 'tip-jar', can_add: true }),
    expect.objectContaining({ type: 'service-card', can_add: true }),
    expect.objectContaining({ type: 'pricing-table', can_add: true }),
  ]);
  const refused = await call(
    request,
    'tools/call',
    {
      name: 'add_section',
      arguments: {
        ...site,
        type: 'featured-pack',
        settings: {
          title: 'My guide',
          sell: { itemId: 'made-up', variantId: 'v1', priceId: 'p1' },
        },
      },
    },
    token
  );
  expect((await refused.json()).result.isError).toBe(true);
  const added = await tool(request, token, 'add_section', {
    ...site,
    type: 'featured-pack',
    settings: { title: 'My guide', detail: 'Forty pages of tips.' },
  });
  expect(added.note).toBe(NOTE);
  expect(added.section.on_sale).toBe(false);
  expect(added.section.settings.sell).toBeUndefined();

  // The agent reads where selling stands; only the creator moves it on.
  const status = await tool(request, token, 'get_selling_status', site);
  expect(status.selling).toBe('checked');
  expect(status.seller).toBe('not-set-up');
  expect(status.draft_sections).toEqual([
    expect.objectContaining({
      section_id: added.section.section_id,
      state: 'not-on-sale',
      added_by_assistant: true,
      note: NOTE,
    }),
  ]);
  const publish = await call(
    request,
    'tools/call',
    { name: 'publish_draft', arguments: { ...site, request_key: 'sell-1' } },
    token
  );
  const published = (await publish.json()).result;
  expect(published.isError).toBe(true);
  expect(published.content[0].text).toContain('only the creator can publish');

  // The editor lists it as not on sale, added by the assistant.
  await page.goto(`/sites/${siteId}/edit`);
  await expect(
    page.locator('[data-editor-block="featured-pack"] [data-sale-note]')
  ).toHaveText(NOTE);

  // Publish lists it under the agent's changes, as not on sale.
  await page.goto(`/sites/${siteId}/publish`);
  const list = page.getByRole('region', { name: 'Changed by an AI assistant' });
  await expect(list).toContainText('Featured product');
  await expect(list.locator('[data-sale-note]')).toHaveText(`${NOTE}.`);
  await expectNoA11yViolations(page);

  // The sale card's Put on sale answers an agent's token with 403.
  const putOnSale = await request.post(`/api/sites/${siteId}/sale-card`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { section_id: added.section.section_id },
  });
  expect(putOnSale.status()).toBe(403);
  expect((await putOnSale.json()).error).toBe('agent_refused');
});
