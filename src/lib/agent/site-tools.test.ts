// The site tools (site-tools.ts) against a local D1 with the real
// migrations and a bucket in memory: list_versions and list_short_links
// read what the creator sees, only on their own sites, and read_link_card
// reads a link's page and keeps its picture. Pages are served by a
// stand-in fetch, never the web. Run with `npm test`.
import '../../test/load-ui.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import { type FileBucket, fileUrl } from '../files.ts';
import { shortLinkStore } from '../short-link-store.ts';
import { appUrl } from '../site.ts';
import { storeFormAnswer } from '../forms.ts';
import { WHO_CAN } from '../permissions.ts';
// After load-ui: the link card reader reaches @levuche/ui (oEmbed links).
const { listFormAnswersTool, listShortLinks, listVersions, readLinkCard } =
  await import('./site-tools.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-site-tools-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
const VIEWING = 'd'.repeat(24);
/** A site the creator runs as an admin, who may see its answers. */
const RUNS = 'e'.repeat(24);
const objects = new Map<string, Uint8Array>();
const bucket: FileBucket = {
  async put(key, value) {
    objects.set(key, value);
  },
  async get() {
    return null;
  },
  async delete(keys) {
    for (const key of [keys].flat()) objects.delete(key);
  },
};

before(async () => {
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      dir,
    ],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  const mine = siteStore(db, { workspaceId: MINE });
  const site = await mine.create('maya');
  assert.ok(site);
  assert.equal(await mine.publish(site.id, 'u1', 'First'), 1);
  assert.equal(await mine.publish(site.id, 'u1', null), 2);
  const made = await shortLinkStore(db, { workspaceId: MINE }).create(
    site.id,
    {
      name: 'spring',
      target: 'https://shop.levuche-test.com/spring',
      source: 'instagram',
      medium: '',
      campaign: '',
    },
    'u1'
  );
  assert.ok(made && typeof made === 'object');
  assert.ok(await siteStore(db, { workspaceId: OTHERS }).create('notmaya'));
  assert.ok(await siteStore(db, { workspaceId: VIEWING }).create('mayaviews'));
  assert.ok(await siteStore(db, { workspaceId: RUNS }).create('mayaruns'));
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const workspace = {
  get: async (id: string) => {
    if (id === OTHERS)
      throw Object.assign(new Error('forbidden'), { status: 403 });
    return { _id: id, name: id } as IWorkspace;
  },
  permissions: async (id: string) => ({
    role:
      id === OTHERS
        ? null
        : id === VIEWING
          ? 'viewer'
          : id === RUNS
            ? 'admin'
            : 'editor',
    isOwner: false,
    permissions: id === MINE ? ['app:site:edit', 'app:site:publish'] : [],
  }),
} as unknown as ScopedActions['workspace'];

const ctx = () =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read', 'sites:edit'],
      claims: { client_id: 'c1' },
    },
    custom: { db, files: bucket },
  }) as never;

type Tool = { execute: (input: never, ctx: never) => unknown };
const call = async <T>(tool: Tool, input: unknown) =>
  (await tool.execute(input as never, ctx())) as T;

async function fails(tool: Tool, input: unknown, code: string) {
  await assert.rejects(
    async () => tool.execute(input as never, ctx()),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}

test('list_versions gives the versions newest first, and which one is live', async () => {
  const answer = await call<{
    live_version: number;
    versions: { number: number; note: string | null; live: boolean }[];
  }>(listVersions, { site_id: MINE });
  assert.equal(answer.live_version, 2);
  assert.deepEqual(
    answer.versions.map((v) => [v.number, v.note, v.live]),
    [
      [2, null, true],
      [1, 'First', false],
    ]
  );
  assert.equal(JSON.stringify(answer).includes('u1'), false, 'no user ids');
  await fails(listVersions, { site_id: OTHERS }, 'not_found');
  await fails(listVersions, { site_id: MINE, extra: 1 }, 'invalid_arguments');
});

test('list_short_links gives each link, where it goes and its clicks', async () => {
  const { short_links } = await call<{
    short_links: {
      name: string;
      address: string;
      sends_to: string;
      source: string | null;
      medium: string | null;
      clicks: number;
    }[];
  }>(listShortLinks, { site_id: MINE });
  assert.equal(short_links.length, 1);
  const [link] = short_links;
  assert.equal(link.address, 'https://maya.levuche.page/go/spring');
  assert.equal(link.sends_to, 'https://shop.levuche-test.com/spring');
  assert.equal(link.source, 'instagram');
  assert.equal(link.medium, null);
  assert.equal(link.clicks, 0);
  const viewing = await call<{ short_links: unknown[] }>(listShortLinks, {
    site_id: VIEWING,
  });
  assert.deepEqual(viewing.short_links, [], 'a viewer may read');
  await fails(listShortLinks, { site_id: OTHERS }, 'not_found');
});

test('list_form_answers gives what visitors sent, newest first, to the owner and admins only', async () => {
  const site = await db
    .prepare(`SELECT id FROM sites WHERE workspace_id = ?1`)
    .bind(RUNS)
    .first<{ id: string }>();
  assert.ok(site);
  for (const name of ['Asha', 'Ben'])
    await storeFormAnswer(db, {
      siteId: site.id,
      pagePath: '',
      blockId: 'b1',
      version: 2,
      answers: [{ label: 'Your name', type: 'text', key: 'name', value: name }],
    });
  await db
    .prepare(
      `UPDATE form_answers SET created_at = '2026-01-01T00:00:00.000Z'
       WHERE answers LIKE '%Asha%'`
    )
    .run();
  const { answers } = await call<{
    answers: {
      page: string;
      section_id: string;
      sent_at: string;
      answers: { question: string; key?: string; value: string }[];
    }[];
  }>(listFormAnswersTool, { site_id: RUNS });
  assert.deepEqual(
    answers.map((one) => one.answers[0].value),
    ['Ben', 'Asha']
  );
  assert.deepEqual(answers[0].answers[0], {
    question: 'Your name',
    key: 'name',
    value: 'Ben',
  });
  assert.equal(answers[0].section_id, 'b1');
  const older = await call<{ answers: unknown[] }>(listFormAnswersTool, {
    site_id: RUNS,
    before: answers[0].sent_at,
  });
  assert.equal(older.answers.length, 1);
  await fails(listFormAnswersTool, { site_id: OTHERS }, 'not_found');
  // An editor or a viewer changes or looks at the page, not its audience,
  // and is told who can in the dashboard's own words (WHO_CAN).
  for (const site_id of [MINE, VIEWING])
    await assert.rejects(
      async () => listFormAnswersTool.execute({ site_id } as never, ctx()),
      (error: unknown) =>
        error instanceof McpToolError &&
        error.code === 'forbidden' &&
        error.message.endsWith(WHO_CAN.seeAudience) &&
        /form answers/.test(error.message)
    );
  await fails(
    listFormAnswersTool,
    { site_id: RUNS, limit: 0 },
    'invalid_arguments'
  );
  assert.deepEqual(listFormAnswersTool.requiredScopes, ['sites:read']);
});

/** A small PNG. */
function png() {
  const be32 = (n: number) => [
    n >>> 24,
    (n >> 16) & 0xff,
    (n >> 8) & 0xff,
    n & 0xff,
  ];
  const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const chunk = (type: string, body: number[]) => [
    ...be32(body.length),
    ...text(type),
    ...body,
    0,
    0,
    0,
    0,
  ];
  return new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk('IHDR', [...be32(12), ...be32(8), 8, 6, 0, 0, 0]),
    ...chunk('IDAT', []),
    ...chunk('IEND', []),
  ]);
}

async function withWeb<T>(run: () => Promise<T>) {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === 'https://shop.levuche-test.com/spring')
      return new Response(
        `<html><head><title>Spring sale</title>
         <meta property="og:description" content="Everything for spring.">
         <meta property="og:image" content="https://shop.levuche-test.com/cover.png">
         </head><body></body></html>`,
        { headers: { 'content-type': 'text/html' } }
      );
    if (url === 'https://shop.levuche-test.com/cover.png')
      return new Response(png(), { headers: { 'content-type': 'image/png' } });
    return real(input);
  }) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = real;
  }
}

test('read_link_card reads a page and keeps its picture for the site', async () => {
  const card = await withWeb(() =>
    call<{ title: string; detail: string; picture: string }>(readLinkCard, {
      site_id: MINE,
      url: 'https://shop.levuche-test.com/spring',
    })
  );
  assert.equal(card.title, 'Spring sale');
  assert.equal(card.detail, 'Everything for spring.');
  assert.ok(card.picture.startsWith(fileUrl(appUrl, '')));
  assert.equal(objects.size, 1);
  await fails(
    readLinkCard,
    { site_id: MINE, url: 'http://localhost/page' },
    'invalid_arguments'
  );
  await fails(
    readLinkCard,
    { site_id: VIEWING, url: 'https://shop.levuche-test.com/spring' },
    'forbidden'
  );
  assert.deepEqual(readLinkCard.requiredScopes, ['sites:edit']);
  assert.deepEqual(listVersions.requiredScopes, ['sites:read']);
  assert.deepEqual(listShortLinks.requiredScopes, ['sites:read']);
});
