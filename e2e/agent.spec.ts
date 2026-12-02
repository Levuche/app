import { createHmac } from 'node:crypto';
import { mintAgentToken } from '@buildbase/sdk/mcp';
import { expect, type APIRequestContext, test } from '@playwright/test';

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
const SECRET = 'e2e-agent-signing-secret-not-a-real-one-0000000000';
const CLIENT_SECRET = 'e2e-agent-client-secret';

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
  id: 'e2e-agent-user',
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
/** One JSON-RPC call to /mcp. */
const call = (
  request: APIRequestContext,
  method: string,
  params: Record<string, unknown>,
  token?: string
) =>
  request.post('/mcp', {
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
  expect((await request.get('/.well-known/agent.json')).status()).toBe(404);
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

test("an agent lists its tools and the creator's pages", async ({
  request,
}) => {
  const token = await tokenFor('e2e-agent-2');
  const tools = await call(request, 'tools/list', {}, token);
  expect(tools.status()).toBe(200);
  const names = ((await tools.json()).result.tools as { name: string }[]).map(
    (tool) => tool.name
  );
  expect(names).toEqual(
    expect.arrayContaining([
      'list_sites',
      'get_page',
      'list_sections',
      'get_section_schema',
      'add_section',
      'update_section',
      'remove_section',
      'reorder_sections',
      'get_user_profile',
    ])
  );
  expect(names).not.toContain('publish_site');
  expect(names).not.toContain('delete_workspace');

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
      userId: 'e2e-agent-user',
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
      userId: 'e2e-agent-user',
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

test('a revoke call that names no agent is refused', async ({ request }) => {
  const answer = await request.post('/api/agent/token/revoke', {
    headers: fromBuildbase({ userId: 'e2e-agent-user', reason: 'x' }),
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
