// Pausing a page's seller in Buildbase from the staff pause (#186), against
// the stand-in Buildbase's selling routes (e2e/stand-in-selling.mjs, which
// the contract test holds to Buildbase's published contract). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSelling, STAND_IN_ORG } from '../../../e2e/stand-in-selling.mjs';
import { pauseReason, pauseSeller, pauseSellerConfig } from './pause-seller.ts';

const TOKEN = `${STAND_IN_ORG}:e2e-not-a-key`;
const config = { serverUrl: 'http://localhost:3101', token: TOKEN };

/** fetch, answered by the stand-in, with each request kept. */
function standIn() {
  const selling = createSelling({ apiToken: TOKEN });
  const sent: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    const { pathname } = new URL(url);
    const answer = await selling.route(init.method ?? 'GET', pathname, {
      headers: Object.fromEntries(
        Object.entries(init.headers ?? {}).map(([k, v]) => [
          k.toLowerCase(),
          String(v),
        ])
      ),
      body: async () => JSON.parse(String(init.body ?? '{}')),
    });
    return new Response(
      typeof answer?.body === 'string'
        ? answer.body
        : JSON.stringify(answer?.body ?? {}),
      { status: answer?.status ?? 404 }
    );
  }) as unknown as typeof fetch;
  return { selling, sent, fetchFn };
}

test('pausing the seller is off without the org API key', async () => {
  assert.equal(pauseSellerConfig({}), null);
  assert.equal(pauseSellerConfig({ BUILDBASE_API_TOKEN: 'no-colon' }), null);
  assert.deepEqual(
    pauseSellerConfig({ BUILDBASE_API_TOKEN: TOKEN }, 'https://api.example/'),
    { serverUrl: 'https://api.example', token: TOKEN }
  );
  assert.equal(await pauseSeller(null, 'x', 'why'), 'off');
});

test('a ready seller is paused once, then answers already', async () => {
  const { selling, sent, fetchFn } = standIn();
  await selling.route('POST', '/e2e/seller', {
    body: async () => ({ workspaceId: 'ws-ready', state: 'ready' }),
  });
  const sellerRef = selling.sellerId('ws-ready');
  const reason = pauseReason('site-1');

  assert.equal(await pauseSeller(config, sellerRef, reason, fetchFn), 'paused');
  assert.equal(
    await pauseSeller(config, sellerRef, reason, fetchFn),
    'already'
  );

  // The org key, and only a reason that names the site.
  assert.equal(
    sent[0].url,
    `http://localhost:3101/api/marketplace/sellers/${sellerRef}/pause`
  );
  assert.equal(
    (sent[0].init.headers as Record<string, string>).authorization,
    `Bearer ${TOKEN}`
  );
  assert.deepEqual(JSON.parse(String(sent[0].init.body)), { reason });
});

test('an unknown seller, a wrong key or no network fails, and never throws', async () => {
  const { fetchFn } = standIn();
  assert.equal(
    await pauseSeller(config, 'f'.repeat(24), 'why', fetchFn),
    'failed'
  );
  assert.equal(
    await pauseSeller({ ...config, token: 'wrong:key' }, 'x', 'why', fetchFn),
    'failed'
  );
  const offline = (async () => {
    throw new TypeError('network');
  }) as unknown as typeof fetch;
  assert.equal(await pauseSeller(config, 'x', 'why', offline), 'failed');
});
