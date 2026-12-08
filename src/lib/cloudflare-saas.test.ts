// Cloudflare for SaaS and the TXT check (#591), against a fetch of the
// test's own. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addHostname,
  domainsOpen,
  ownsDomain,
  readHostname,
  removeHostname,
  saasConfig,
} from './cloudflare-saas.ts';

type Call = { url: string; method: string; body?: string };

function fake(answers: Array<{ status?: number; body: unknown }>) {
  const calls: Call[] = [];
  const fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      body: init.body as string,
    });
    const next = answers.shift() ?? { body: {} };
    return new Response(JSON.stringify(next.body), {
      status: next.status ?? 200,
    });
  }) as unknown as typeof globalThis.fetch;
  return { calls, config: { token: 't', zoneId: 'z', fetch } };
}

test('own domains are open only with a token and zone, or the stand-in', () => {
  assert.equal(domainsOpen(saasConfig({})), false);
  assert.equal(domainsOpen(saasConfig({ CLOUDFLARE_SAAS_TOKEN: 't' })), false);
  assert.equal(
    domainsOpen(
      saasConfig({ CLOUDFLARE_SAAS_TOKEN: 't', CLOUDFLARE_SAAS_ZONE_ID: 'z' })
    ),
    true
  );
  assert.equal(domainsOpen(saasConfig({ DOMAINS_STANDIN: '1' })), true);
});

test('a hostname is asked for with HTTP validation and read back', async () => {
  const { calls, config } = fake([
    {
      body: {
        success: true,
        result: {
          id: 'cf1',
          hostname: 'www.example.com',
          status: 'pending',
          ssl: { status: 'pending_validation' },
        },
      },
    },
  ]);
  const got = await addHostname(config, 'www.example.com');
  assert.deepEqual(got, {
    id: 'cf1',
    status: 'pending',
    sslStatus: 'pending_validation',
    problem: null,
  });
  assert.equal(calls[0].method, 'POST');
  assert.match(calls[0].url, /\/zones\/z\/custom_hostnames$/);
  const sent = JSON.parse(calls[0].body ?? '{}');
  assert.equal(sent.hostname, 'www.example.com');
  assert.equal(sent.ssl.method, 'http');
  // The zone's plan refuses custom_metadata (1413), so none is sent.
  assert.equal(sent.custom_metadata, undefined);
});

test('a hostname the zone already has is found instead', async () => {
  const { config } = fake([
    {
      status: 409,
      body: {
        success: false,
        errors: [{ code: 1406, message: 'Duplicate custom hostname found.' }],
      },
    },
    {
      body: {
        success: true,
        result: [
          {
            id: 'cf9',
            hostname: 'www.example.com',
            status: 'active',
            ssl: { status: 'active' },
          },
        ],
      },
    },
  ]);
  assert.equal((await addHostname(config, 'www.example.com'))?.id, 'cf9');
});

test('Cloudflare’s problem is kept, and a removed hostname reads as gone', async () => {
  const { config } = fake([
    {
      body: {
        success: true,
        result: {
          id: 'cf1',
          hostname: 'www.example.com',
          status: 'pending',
          ssl: {
            status: 'pending_validation',
            validation_errors: [{ message: 'CNAME not found' }],
          },
        },
      },
    },
    {
      status: 404,
      body: { success: false, errors: [{ code: 1436, message: 'not found' }] },
    },
    { status: 404, body: { success: false, errors: [] } },
  ]);
  assert.equal(
    (await readHostname(config, 'cf1', 'www.example.com'))?.problem,
    'CNAME not found'
  );
  assert.equal(await readHostname(config, 'cf1', 'www.example.com'), null);
  await removeHostname(config, 'cf1');
});

test('the TXT record must hold the page’s exact value', async () => {
  const txt = (data: string[]) =>
    fake([{ body: { Answer: data.map((one) => ({ data: one })) } }]).config;
  assert.equal(
    await ownsDomain(txt(['"levuche-verify=abc"']), 'www.example.com', 'abc'),
    true
  );
  assert.equal(
    await ownsDomain(
      txt(['"levuche-" "verify=abc"']),
      'www.example.com',
      'abc'
    ),
    true
  );
  assert.equal(
    await ownsDomain(txt(['"levuche-verify=xyz"']), 'www.example.com', 'abc'),
    false
  );
  assert.equal(await ownsDomain(txt([]), 'www.example.com', 'abc'), false);
  const { calls, config } = fake([{ body: {} }]);
  await ownsDomain(config, 'www.example.com', 'abc');
  assert.match(calls[0].url, /name=_levuche\.www\.example\.com&type=TXT/);
});

test('the stand-in answers without Cloudflare', async () => {
  const config = { standIn: true };
  assert.equal(await ownsDomain(config, 'www.example.com', 'x'), true);
  assert.equal(await ownsDomain(config, 'unverified.example.com', 'x'), false);
  assert.equal((await addHostname(config, 'www.example.com')).status, 'active');
  assert.equal(
    (await addHostname(config, 'waiting.example.com')).status,
    'pending'
  );
});
