// make_showcase_story (app#743) against a local D1 with the real
// migrations and a stand-in story collection and browser: only a showcase
// publisher, only from a permanent showcase, nothing saved while screenshots
// are off, and a draft with three pictures when they're on.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import { ScreenshotError, type ShotDevice } from '../page-screenshots.ts';
import { makeShowcase, setShowcasePermanent } from '../showcase-store.ts';
import type { ShowcaseStories, StoredStory } from '../showcase-stories.ts';
import { makeShowcaseStory } from './showcase-story-tools.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-make-story-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const TEAM = 'a'.repeat(24);
const STORE = 'https://storage.googleapis.com/buildbase/orgs/o-dev/assets';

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
  // One page per workspace.
  for (const [n, handle] of ['mayamakes', 'claimable', 'plainpage'].entries()) {
    const sites = siteStore(db, { workspaceId: `${TEAM.slice(1)}${n}` });
    assert.ok(
      await sites.create(
        handle,
        handle === 'mayamakes'
          ? [{ type: 'creator-header', props: { name: 'Maya Makes' } }]
          : []
      )
    );
    if (handle === 'plainpage') continue;
    const site = (await sites.list())[0];
    assert.equal(
      await makeShowcase(db, {
        siteId: site.id,
        account: { platform: 'instagram', handle: `${handle}.ig` },
        by: 'pub1',
      }),
      'made'
    );
    if (handle === 'mayamakes') await setShowcasePermanent(db, site.id, true);
  }
  process.env.STAFF_USER_IDS = 'pub1,staff2';
  process.env.STAFF_EMAIL_DOMAINS = '';
  process.env.SHOWCASE_PUBLISHERS = 'pub1';
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** A 20 by 10 PNG, as the browser would answer. */
function png() {
  const be32 = (n: number) => [
    (n >>> 24) & 255,
    (n >>> 16) & 255,
    (n >>> 8) & 255,
    n & 255,
  ];
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const chunk = (type: string, body: number[]) => [
    ...be32(body.length),
    ...ascii(type),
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
    ...chunk('IHDR', [...be32(20), ...be32(10), 8, 6, 0, 0, 0]),
    ...chunk('IDAT', []),
    ...chunk('IEND', []),
  ]);
}

/** An in-memory story collection with the same calls as Buildbase's. */
function storyStandIn() {
  const records: StoredStory[] = [];
  const uploads: string[] = [];
  const store = {
    list: async () => records,
    find: async (slug: string) =>
      records.find((r) => r.data.slug === slug) ?? null,
    create: async (data: Record<string, unknown>) => {
      const row = {
        record_id: `r${records.length + 1}`,
        created_at: new Date().toISOString(),
        data,
      };
      records.push(row);
      return row;
    },
    update: async () => {
      throw new Error('make_showcase_story never changes a story');
    },
    remove: async () => {},
    upload: async (name: string) => {
      uploads.push(name);
      return `${STORE}/${name}`;
    },
    measure: async (pictures: string[]) =>
      Object.fromEntries(pictures.map((p) => [p, { width: 20, height: 10 }])),
  } as unknown as ShowcaseStories;
  return { records, uploads, store };
}

const ctx = (
  id: string,
  stories: ShowcaseStories,
  shooter: ((url: string, device: ShotDevice) => Promise<Uint8Array>) | null
) =>
  ({
    bb: {
      users: { getProfile: async () => ({ id }) },
    } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: id,
      scopes: ['sites:read', 'sites:edit'],
      claims: { client_id: 'c1' },
    },
    custom: { db, showcaseStories: stories, shooter },
  }) as never;

async function refused(run: unknown, code: string, words?: RegExp) {
  await assert.rejects(Promise.resolve(run), (error: unknown) => {
    assert.ok(error instanceof McpToolError, String(error));
    assert.equal(error.code, code, error.message);
    if (words) assert.match(error.message, words);
    return true;
  });
}

test('only a showcase publisher, and only from a permanent showcase', async () => {
  const { store, records } = storyStandIn();
  const shots: string[] = [];
  const shooter = async (url: string) => {
    shots.push(url);
    return png();
  };
  await refused(
    makeShowcaseStory.execute(
      { page: 'mayamakes' } as never,
      ctx('staff2', store, shooter)
    ),
    'forbidden'
  );
  for (const page of ['claimable', 'plainpage', 'nobody', 'https://x.example'])
    await refused(
      makeShowcaseStory.execute({ page } as never, ctx('pub1', store, shooter)),
      'invalid_arguments',
      /isn’t a permanent showcase/
    );
  // Nothing visited, nothing saved.
  assert.deepEqual(shots, []);
  assert.deepEqual(records, []);
});

test('switched off, it saves nothing and answers the filled fields', async () => {
  const { store, records, uploads } = storyStandIn();
  const answer = (await makeShowcaseStory.execute(
    { page: 'https://mayamakes.levuche.page' } as never,
    ctx('pub1', store, null)
  )) as Record<string, unknown>;
  assert.equal(answer.saved, 'nothing');
  assert.equal(answer.screenshots, 'off');
  const fields = answer.fields as Record<string, unknown>;
  assert.equal(fields.slug, 'mayamakes');
  assert.equal(fields.live_url, 'https://mayamakes.levuche.page');
  assert.equal(fields.brand_url, 'https://www.instagram.com/mayamakes.ig/');
  assert.equal(fields.relationship, 'demo-public-info');
  assert.equal(fields.brand_name, 'Maya Makes');
  assert.deepEqual(records, []);
  assert.deepEqual(uploads, []);
});

test('switched on, it takes three pictures and saves a draft with them', async () => {
  const { store, records, uploads } = storyStandIn();
  const shots: [string, ShotDevice][] = [];
  const answer = (await makeShowcaseStory.execute(
    { page: '@MayaMakes', slug: 'maya-makes' } as never,
    ctx('pub1', store, async (url, device) => {
      shots.push([url, device]);
      return png();
    })
  )) as Record<string, unknown>;
  assert.deepEqual(shots, [
    ['https://mayamakes.levuche.page', 'computer'],
    ['https://mayamakes.levuche.page', 'tablet'],
    ['https://mayamakes.levuche.page', 'phone'],
  ]);
  assert.equal(uploads.length, 3);
  assert.equal(answer.saved, 'added');
  assert.equal(answer.status, 'draft');
  assert.equal(records.length, 1);
  const data = records[0].data;
  assert.equal(data.slug, 'maya-makes');
  assert.equal(data.status, 'draft');
  assert.ok(
    String(data.cover_image).startsWith(
      `${STORE}/showcase-maya-makes-computer-`
    )
  );
  assert.ok(
    String(data.body).includes('device=&quot;phone&quot;') ||
      String(data.body).includes('phone')
  );

  // The same slug again changes nothing.
  await refused(
    makeShowcaseStory.execute(
      { page: 'mayamakes', slug: 'maya-makes' } as never,
      ctx('pub1', store, async () => png())
    ),
    'invalid_arguments',
    /exists already/
  );
  assert.equal(records.length, 1);
});

test('when Cloudflare refuses a picture, no story is saved', async () => {
  const { store, records } = storyStandIn();
  await refused(
    makeShowcaseStory.execute(
      { page: 'mayamakes', slug: 'refused' } as never,
      ctx('pub1', store, async (_url, device) => {
        if (device === 'tablet')
          throw new ScreenshotError('Cloudflare’s browser is busy.', 429);
        return png();
      })
    ),
    'not_now',
    /Nothing saved/
  );
  assert.deepEqual(records, []);
});
