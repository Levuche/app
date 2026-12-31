// The nightly look at Buildbase's list of erased buyers (app#1572), against
// a local D1. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../../src/lib/db.ts';
import { sellingDb } from '../../src/lib/selling/db.ts';
import { tipMessageStore } from '../../src/lib/selling/tips.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { eraseMissedBuyers } from './erased-buyers.ts';

type Databases = { DB: D1Database; LEARNING_DB: D1Database };
const dir = mkdtempSync(join(tmpdir(), 'levuche-erased-buyers-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<Databases>>>;
let env: Databases & { FILES: { delete: () => Promise<void> } };
let siteId: string;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<Databases>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: groupedD1(proxy.env.DB),
    LEARNING_DB: proxy.env.LEARNING_DB,
    FILES: { delete: async () => {} },
  };
  const site = await siteStore(env.DB, { workspaceId: 'ws-missed' }).create(
    'missed'
  );
  assert.ok(site);
  siteId = site.id;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const config = { serverUrl: 'https://buildbase.test', token: 'org:made-up' };
const order = (n: number) => n.toString(16).padStart(24, '0');
const tip = (id: string) =>
  tipMessageStore(sellingDb(env)).save(siteId, id, 'Thank you!', null);
const tipsLeft = async () =>
  (await sellingDb(env).prepare('SELECT order_id FROM tip_messages').all())
    .results.length;

const part = (runId: string, orderIds: string[]) => ({
  runId,
  part: 1,
  parts: 1,
  orderIds,
  sellerIds: [],
  at: '2026-12-28T00:00:00.000Z',
});

/** Buildbase's list, a page for each entry, and what was asked of it. */
function list(...pages: unknown[][]) {
  const asked: string[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    asked.push(url);
    assert.equal(
      (init.headers as Record<string, string>).authorization,
      'Bearer org:made-up'
    );
    const at = Number(new URL(url).searchParams.get('after') ?? 0);
    return Response.json({
      docs: pages[at] ?? [],
      next: at + 1 < pages.length ? String(at + 1) : null,
    });
  }) as unknown as typeof fetch;
  return { asked, fetchFn };
}

test('what the webhook missed is forgotten, from every page, once', async () => {
  await tip(order(1));
  await tip(order(2));
  await tip(order(3));
  const { asked, fetchFn } = list(
    [part('a', [order(1)])],
    [part('b', [order(2)])]
  );
  assert.deepEqual(await eraseMissedBuyers(env, config, { fetchFn }), {
    erased: 2,
    unread: 0,
  });
  assert.deepEqual(asked, [
    'https://buildbase.test/api/v1/server/commerce/erasures',
    'https://buildbase.test/api/v1/server/commerce/erasures?after=1',
  ]);
  assert.equal(await tipsLeft(), 1);
  const { results } = await sellingDb(env)
    .prepare('SELECT id, heard_by AS heardBy FROM buyer_erasures ORDER BY id')
    .all();
  assert.deepEqual(
    results.map((one) => ({ ...one })),
    [
      { id: 'a-1', heardBy: 'list' },
      { id: 'b-1', heardBy: 'list' },
    ]
  );
  // The next night finds nothing to do.
  assert.deepEqual(await eraseMissedBuyers(env, config, { fetchFn }), {
    erased: 0,
    unread: 0,
  });
});

test('a database put back from an older copy forgets again', async () => {
  await tip(order(1));
  await sellingDb(env)
    .prepare("DELETE FROM buyer_erasures WHERE id = 'a-1'")
    .run();
  const { fetchFn } = list([part('a', [order(1)])]);
  assert.equal((await eraseMissedBuyers(env, config, { fetchFn })).erased, 1);
  assert.equal(await tipsLeft(), 1);
});

test('a part it can’t read is counted, and the others still go', async () => {
  await tip(order(4));
  const { fetchFn } = list([{ runId: 'c' }, part('d', [order(4)])]);
  assert.deepEqual(await eraseMissedBuyers(env, config, { fetchFn }), {
    erased: 1,
    unread: 1,
  });
});

test('no key, no bucket, a refusal, a silence and a broken answer end quietly', async () => {
  const none = { erased: 0, unread: 0 };
  const { fetchFn } = list([part('e', [order(3)])]);
  assert.deepEqual(await eraseMissedBuyers(env, null, { fetchFn }), {
    off: 'no-key',
    ...none,
  });
  assert.deepEqual(
    await eraseMissedBuyers({ DB: env.DB }, config, { fetchFn }),
    { off: 'no-bucket', ...none }
  );
  const answers: [() => Promise<Response>, string][] = [
    [async () => new Response('', { status: 403 }), '403'],
    [async () => Response.json({ error: true }), 'not-a-list'],
    [
      async () => {
        throw new TypeError('fetch failed');
      },
      'TypeError',
    ],
  ];
  for (const [answer, failed] of answers)
    assert.deepEqual(
      await eraseMissedBuyers(env, config, {
        fetchFn: answer as unknown as typeof fetch,
      }),
      { ...none, failed }
    );
  assert.equal(await tipsLeft(), 1);
});
