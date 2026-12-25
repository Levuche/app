// Whether a page may be deleted: one that sold stays, one that didn't has
// its open checkouts ended first, and nothing goes while Buildbase can't
// tell. Against a local D1 with the real migrations. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { createSelling, STAND_IN_ORG } from '../../../e2e/stand-in-selling.mjs';
import { migratedD1 } from '../../test/d1.ts';
import { siteStore } from '../db.ts';
import { noteFirstOrder } from './first-order.ts';
import { askStopUnsold, deleteStop, hasSold, type StopUnsold } from './sold.ts';
import { setSeller } from './switches.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-sold-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const ON = { WIND_DOWN: 'on' };
const DAY = new Date('2026-12-08T10:00:00.000Z');

/** A page as the screens read it, that sold or has a seller when asked. */
async function page(name: string, { seller = false, sold = false } = {}) {
  const store = siteStore(db, { workspaceId: `ws-${name}` });
  const made = await store.create(name);
  assert.ok(made);
  if (seller) await setSeller(db, made.id, `seller-${name}`);
  if (sold) await noteFirstOrder(db, made.id, DAY);
  const read = async () => {
    const site = await store.get(made.id);
    assert.ok(site);
    return { ...site, workspaceId: `ws-${name}` };
  };
  return { site: await read(), read };
}

/** Buildbase's answer, and what it was asked. */
function answering(answer: StopUnsold) {
  const asked: string[] = [];
  return {
    asked,
    stop: async (workspaceId: string) => {
      asked.push(workspaceId);
      return answer;
    },
  };
}

test('off, any page may go and Buildbase isn’t asked', async () => {
  const { site } = await page('off', { seller: true, sold: true });
  const bb = answering('sold');
  for (const env of [{}, { WIND_DOWN: '' }, { WIND_DOWN: 'off' }]) {
    assert.equal(hasSold(site, env), false);
    assert.equal(await deleteStop(db, site, bb.stop, { env }), null);
  }
  assert.deepEqual(bb.asked, []);
});

test('a page that sold stays, without asking', async () => {
  const { site } = await page('sold', { seller: true, sold: true });
  const bb = answering('ended');
  assert.equal(hasSold(site, ON), true);
  assert.equal(await deleteStop(db, site, bb.stop, { env: ON }), 'sold');
  assert.deepEqual(bb.asked, []);
});

test('a page that never could sell goes without asking', async () => {
  const { site } = await page('plain');
  const bb = answering('busy');
  assert.equal(hasSold(site, ON), false);
  assert.equal(await deleteStop(db, site, bb.stop, { env: ON }), null);
  assert.deepEqual(bb.asked, []);
});

test('a page with a seller goes once its open checkouts ended', async () => {
  const { site, read } = await page('unsold', { seller: true });
  const bb = answering('ended');
  assert.equal(await deleteStop(db, site, bb.stop, { env: ON }), null);
  assert.deepEqual(bb.asked, ['ws-unsold']);
  assert.equal((await read()).firstOrderAt, null);
});

test('no answer, or no one to ask: it stays, and nothing is noted', async () => {
  const { site, read } = await page('busy', { seller: true });
  const bb = answering('busy');
  assert.equal(await deleteStop(db, site, bb.stop, { env: ON }), 'busy');
  assert.equal(await deleteStop(db, site, undefined, { env: ON }), 'busy');
  assert.equal((await read()).firstOrderAt, null);
});

test('someone bought meanwhile: it stays, from then on', async () => {
  const { site, read } = await page('bought', { seller: true });
  const bb = answering('sold');
  assert.equal(
    await deleteStop(db, site, bb.stop, { env: ON, now: DAY }),
    'just-sold'
  );
  const now = await read();
  assert.equal(now.firstOrderAt, DAY.toISOString());
  assert.equal(await deleteStop(db, now, bb.stop, { env: ON }), 'sold');
  assert.deepEqual(bb.asked, ['ws-bought']);
});

test('an order between the check and the delete keeps the page', async () => {
  const { site, read } = await page('meanwhile', { seller: true });
  const store = siteStore(db, { workspaceId: site.workspaceId });
  const bb = answering('ended');
  assert.equal(await deleteStop(db, site, bb.stop, { env: ON }), null);
  await noteFirstOrder(db, site.id, DAY);
  assert.equal(await store.deleteSite(site.id, { unlessSold: true }), false);
  assert.equal((await read()).status, 'unpublished');
  // One that never sold goes; with the setting off, so does this one.
  const other = await page('nothing-meanwhile', { seller: true });
  assert.equal(
    await siteStore(db, {
      workspaceId: other.site.workspaceId,
    }).deleteSite(other.site.id, { unlessSold: true }),
    true
  );
  assert.equal(await store.deleteSite(site.id), true);
});

test('Buildbase is asked as the owner’s session, and each answer read', async () => {
  const selling = createSelling({ apiToken: `${STAND_IN_ORG}:e2e-not-a-key` });
  const sent: RequestInit[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init: RequestInit) => {
    sent.push(init);
    const answer = await selling.route(
      init.method!,
      new URL(String(input)).pathname,
      { headers: Object.fromEntries(new Headers(init.headers)) }
    );
    return Response.json(answer!.body, { status: answer!.status });
  }) as typeof fetch;
  const at = { serverUrl: 'https://bb.test/', sessionId: 's1', fetchFn };
  const say = (answer: string) =>
    selling.route('POST', '/e2e/stop-unsold', {
      body: async () => ({ workspaceId: 'w1', answer }),
    });

  assert.equal(await askStopUnsold('w1', at), 'ended');
  assert.equal(new Headers(sent[0].headers).get('x-session-id'), 's1');
  assert.ok(new Headers(sent[0].headers).get('idempotency-key'));
  await say('sold');
  assert.equal(await askStopUnsold('w1', at), 'sold');
  await say('busy');
  assert.equal(await askStopUnsold('w1', at), 'busy');
  // Buildbase's own setting is off: as before.
  await say('off');
  assert.equal(await askStopUnsold('w1', at), 'ended');

  // Refused, an answer in another shape, no answer, no session.
  const answers = (status: number, body: unknown) =>
    askStopUnsold('w1', {
      ...at,
      fetchFn: async () => Response.json(body, { status }),
    });
  assert.equal(await answers(403, { message: 'Not allowed' }), 'busy');
  assert.equal(await answers(409, { code: 'ANOTHER' }), 'busy');
  assert.equal(await answers(200, {}), 'busy');
  assert.equal(await answers(200, null), 'busy');
  assert.equal(
    await askStopUnsold('w1', {
      ...at,
      fetchFn: async () => {
        throw new TypeError('down');
      },
    }),
    'busy'
  );
  assert.equal(await askStopUnsold('w1', { ...at, sessionId: null }), 'busy');
});
