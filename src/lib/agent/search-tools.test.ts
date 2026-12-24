// search and fetch (search-tools.ts), the two tools ChatGPT's deep research
// and company knowledge call, against a local D1 with the real migrations:
// they find and read the creator's own pages and sections, never anyone
// else's or a deleted one, and the server refuses both without sites:read.
// Buildbase is a stand-in that knows which workspaces the creator belongs
// to. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { createMcpHandler, McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../../test/load-ui.ts';
import { siteStore } from '../db.ts';
import { migratedD1 } from '../../test/d1.ts';

const { fetchTool, queryTerms, searchFetchTools, searchPages, searchTool } =
  await import('./search-tools.ts');
const { appUrl } = await import('../site.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-search-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
const DELETED = 'c'.repeat(24);
let mySite = '';
let home = '';
let textSection = '';
let questions = '';
let othersSection = '';
let deletedHome = '';

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;

  const mine = siteStore(db, { workspaceId: MINE });
  const site = await mine.create('maya', [
    {
      type: 'creator-header',
      props: { name: 'Maya Ceramics', tagline: 'Pots and classes in Lisbon' },
    },
    {
      type: 'text-block',
      props: {
        text: 'Weekend **kintsugi** workshops for beginners. [Book a seat](https://example.com/book)',
      },
    },
    {
      type: 'faq-list',
      props: {
        items: [
          {
            question: 'Do I bring tools?',
            answer: 'No, every tool is ready for you.',
          },
        ],
      },
    },
    { type: 'spacer', props: {} },
  ]);
  assert.ok(site);
  mySite = site.id;
  const [page] = await mine.pages(site.id);
  home = page.id;
  const blocks = await mine.blocks(page.id);
  textSection = blocks.find((block) => block.type === 'text-block')?.id ?? '';
  questions = blocks.find((block) => block.type === 'faq-list')?.id ?? '';
  assert.ok(textSection && questions);

  // Someone else's page, and the creator's own deleted one, with the same words.
  const others = siteStore(db, { workspaceId: OTHERS });
  const notMine = await others.create('notmaya', [
    { type: 'text-block', props: { text: 'Kintsugi workshops, not Maya’s.' } },
  ]);
  assert.ok(notMine);
  const [othersHome] = await others.pages(notMine.id);
  othersSection = (await others.blocks(othersHome.id))[0].id;

  const gone = siteStore(db, { workspaceId: DELETED });
  const deleted = await gone.create('oldmaya', [
    { type: 'text-block', props: { text: 'Old kintsugi workshops.' } },
  ]);
  assert.ok(deleted);
  deletedHome = (await gone.pages(deleted.id))[0].id;
  await gone.deleteSite(deleted.id);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** Buildbase as a creator who belongs to MINE and DELETED, not OTHERS. */
const workspaceOf = (id: string) =>
  ({ _id: id, name: id === MINE ? 'Maya Ceramics' : 'Old page' }) as IWorkspace;
const workspace = {
  list: async () => [workspaceOf(MINE), workspaceOf(DELETED)],
  get: async (id: string) => {
    if (id === OTHERS)
      throw Object.assign(new Error('forbidden'), { status: 403 });
    return workspaceOf(id);
  },
  permissions: async (id: string) => ({
    role: id === OTHERS ? null : 'editor',
    isOwner: false,
    permissions: ['app:site:edit', 'app:site:publish'],
  }),
} as unknown as ScopedActions['workspace'];

const ctx = (actions = workspace) =>
  ({
    bb: { workspace: actions } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read'],
      claims: { client_id: 'c1' },
    },
    custom: { db },
  }) as never;

type Found = { results: { id: string; title: string; url?: string }[] };
type Fetched = {
  id: string;
  title: string;
  text: string;
  url?: string;
  metadata?: Record<string, unknown>;
};

/** What a tool answers, as the agent reads it (structuredContent). */
const answer = async <T>(
  tool: { execute: (input: never, ctx: never) => unknown },
  input: unknown
) =>
  ((await tool.execute(input as never, ctx())) as { structuredContent: T })
    .structuredContent;

const searchFor = (query: string) => answer<Found>(searchTool, { query });
const read = (id: string) => answer<Fetched>(fetchTool, { id });

test('a query is read as its telling words', () => {
  assert.deepEqual(queryTerms('What are Maya’s Café classes?'), [
    'maya',
    'cafe',
    'classes',
  ]);
  assert.deepEqual(queryTerms('the'), ['the']);
  assert.deepEqual(queryTerms('?!'), []);
});

test("search finds a section by its words on the creator's own site, and nothing on anyone else's", async () => {
  const { results } = await searchFor('kintsugi workshops');
  const ids = results.map((result) => result.id);
  assert.ok(ids.includes(`section:${MINE}:${textSection}`), ids.join(', '));
  assert.ok(ids.includes(`page:${MINE}:${home}`), ids.join(', '));
  // Not someone else's page, and not the creator's own deleted one.
  for (const id of ids) assert.ok(id.includes(`:${MINE}:`), id);
  assert.equal(
    ids.some((id) => id.includes(othersSection) || id.includes(deletedHome)),
    false
  );

  const section = results.find(
    (result) => result.id === `section:${MINE}:${textSection}`
  );
  assert.equal(section?.title, 'Text · Maya Ceramics');
  // Not live yet: the address is the section's place in the editor.
  assert.equal(
    section?.url,
    `${appUrl}/sites/${MINE}/edit?block=${textSection}`
  );

  // Any case and accents; an answer in a list item; nothing for no match.
  assert.ok(
    (await searchFor('KINTSUGÍ')).results.some(
      (result) => result.id === `section:${MINE}:${textSection}`
    )
  );
  assert.equal(
    (await searchFor('bring tools')).results.filter((result) =>
      result.id.startsWith('section:')
    )[0]?.id,
    `section:${MINE}:${questions}`
  );
  assert.deepEqual((await searchFor('trombone')).results, []);
});

test('search asks Buildbase only about pages shared with the creator', async () => {
  const asked: string[] = [];
  const as = (
    createdBy: string,
    permissions: (id: string) => Promise<unknown>
  ) =>
    ({
      list: async () => [{ ...workspaceOf(MINE), createdBy }],
      get: async () => assert.fail('a listed page is not asked for again'),
      permissions: (id: string) => {
        asked.push(id);
        return permissions(id);
      },
    }) as unknown as typeof workspace;
  const found = async (actions: typeof workspace) =>
    (await searchPages('kintsugi', ctx(actions))).length;

  // A page they made is theirs, and needs no question.
  assert.ok(await found(as('u1', async () => assert.fail('asked'))));
  assert.deepEqual(asked, []);
  // On a page shared with them, any role may read; none, or a refusal, not.
  assert.ok(await found(as('u2', async () => ({ role: 'viewer' }))));
  assert.deepEqual(asked, [MINE]);
  assert.equal(await found(as('u2', async () => ({ role: null }))), 0);
  const failing = (status: number) =>
    as('u2', async () => {
      throw Object.assign(new Error('no'), { status });
    });
  assert.equal(await found(failing(403)), 0);
  // Buildbase down is said, never "nothing found".
  await assert.rejects(found(failing(500)));
});

test("fetch answers the page's text, and one section's", async () => {
  const page = await read(`page:${MINE}:${home}`);
  assert.equal(page.id, `page:${MINE}:${home}`);
  assert.equal(page.title, 'Maya Ceramics');
  assert.equal(page.url, `${appUrl}/sites/${MINE}/edit`);
  for (const words of [
    'Maya Ceramics',
    'Pots and classes in Lisbon',
    'Weekend kintsugi workshops for beginners.',
    'Book a seat',
    'Do I bring tools? · No, every tool is ready for you.',
  ])
    assert.ok(page.text.includes(words), words);
  // Plain text: no marks from the text block's own format.
  assert.equal(page.text.includes('**'), false);
  assert.equal(page.metadata?.kind, 'page');
  assert.equal(page.metadata?.site_id, MINE);
  assert.equal(page.metadata?.read_from, 'draft');
  assert.equal(page.metadata?.live, false);

  const section = await read(`section:${MINE}:${questions}`);
  assert.equal(section.title, 'Questions and answers · Maya Ceramics');
  assert.equal(
    section.text,
    'Do I bring tools? · No, every tool is ready for you.'
  );
  assert.equal(section.metadata?.section_id, questions);
  assert.equal(section.metadata?.section_type, 'faq-list');
});

test("fetch finds nothing on someone else's site, a deleted one or a made-up id", async () => {
  for (const id of [
    `section:${OTHERS}:${othersSection}`,
    `page:${DELETED}:${deletedHome}`,
    `page:${MINE}:${textSection}`,
    `section:${MINE}:${home}`,
    'page:nothing',
  ])
    await assert.rejects(
      async () => fetchTool.execute({ id } as never, ctx()),
      (error: unknown) =>
        error instanceof McpToolError && error.code === 'not_found',
      id
    );
  for (const [tool, input] of [
    [fetchTool, { id: `page:${MINE}:${home}`, extra: 1 }],
    [fetchTool, { id: 7 }],
    [searchTool, { query: '' }],
    [searchTool, { query: 'kintsugi', site_id: MINE }],
  ] as const)
    await assert.rejects(
      async () => tool.execute(input as never, ctx()),
      (error: unknown) =>
        error instanceof McpToolError && error.code === 'invalid_arguments',
      JSON.stringify(input)
    );
});

test('both are read-only, named as ChatGPT calls them, with closed input', () => {
  assert.deepEqual(
    searchFetchTools.map((tool) => tool.name),
    ['search', 'fetch']
  );
  for (const tool of searchFetchTools) {
    assert.deepEqual(tool.requiredScopes, ['sites:read'], tool.name);
    assert.equal(tool.annotations?.readOnlyHint, true, tool.name);
    assert.equal(tool.annotations?.destructiveHint, false, tool.name);
    assert.equal(tool.annotations?.openWorldHint, false, tool.name);
    assert.equal(
      (tool.inputSchema as { additionalProperties?: boolean })
        .additionalProperties,
      false,
      tool.name
    );
    assert.ok(tool.outputSchema, tool.name);
  }
});

/** The tools behind the kit's own server, for a token with these scopes. */
async function callAs(
  scopes: string[],
  name: string,
  args: Record<string, unknown>
) {
  const handler = createMcpHandler({
    buildbase: {
      withSession: () => ({ workspace }) as unknown as ScopedActions,
    },
    builtinTools: false,
    tools: searchFetchTools,
    context: () => ({ db }),
    auth: {
      verify: () => ({
        sessionId: 's1',
        userId: 'u1',
        scopes,
        claims: { client_id: 'c1' },
      }),
      resourceMetadataUrl:
        'https://app.levuche-test.com/.well-known/oauth-protected-resource/mcp',
      stepUp: true,
    },
  });
  const response = await handler.handle({
    method: 'POST',
    headers: {
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
      'mcp-protocol-version': '2025-11-25',
      authorization: 'Bearer test-only-token',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  const challenge =
    Object.entries(response.headers).find(
      ([header]) => header.toLowerCase() === 'www-authenticate'
    )?.[1] ?? '';
  return { status: response.status, challenge, body: response.body };
}

test('without sites:read, the server refuses both and asks for it', async () => {
  for (const scopes of [[], ['sites:edit']])
    for (const [name, args] of [
      ['search', { query: 'kintsugi' }],
      ['fetch', { id: `page:${MINE}:${home}` }],
    ] as const) {
      const refused = await callAs(scopes, name, args);
      assert.equal(refused.status, 403, `${name} with ${scopes.join(',')}`);
      assert.match(refused.challenge, /insufficient_scope/);
      assert.match(refused.challenge, /sites:read/);
      assert.equal(refused.body.includes('Maya Ceramics'), false, name);
    }

  const allowed = await callAs(['sites:read'], 'search', {
    query: 'kintsugi',
  });
  assert.equal(allowed.status, 200);
  const { result } = JSON.parse(allowed.body) as {
    result: { isError?: boolean; structuredContent: Found };
  };
  assert.equal(result.isError ?? false, false);
  assert.ok(
    result.structuredContent.results.some(
      (found) => found.id === `section:${MINE}:${textSection}`
    )
  );
});

test('a live page is found at its address on levuche.page', async () => {
  assert.equal(
    await siteStore(db, { workspaceId: MINE }).publish(mySite, 'u1', 'First'),
    1
  );
  const { results } = await searchFor('kintsugi');
  assert.equal(
    results.find((result) => result.id === `page:${MINE}:${home}`)?.url,
    'https://maya.levuche.page/'
  );
  const section = await read(`section:${MINE}:${textSection}`);
  assert.equal(section.url, 'https://maya.levuche.page/');
  assert.equal(section.metadata?.live, true);
  assert.equal(section.metadata?.has_unpublished_changes, false);
});
