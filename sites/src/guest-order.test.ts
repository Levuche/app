// How the Worker asks Buildbase about one order: as the app's server when it
// may, and the browser's own way when it can't. Everything here is made up.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { askOrder, forgetRefusedKey } from './guest-order.ts';

const KEY = { orgId: 'org1', token: 'org1:made-up', server: 'https://bb.test' };
const LINK = { orderId: 'a'.repeat(24), token: 'made-up-order-token' };
const IP = '203.0.113.9';
const SERVER = `/api/v1/server/commerce/guest/orders/${LINK.orderId}`;
const GUEST = `/api/v1/guest/org1/orders/${LINK.orderId}`;

interface Call {
  method: string;
  path: string;
  headers: Headers;
  body: unknown;
}
let calls: Call[] = [];
/** What the server's own route answers; the browser's always says 200. */
let server: () => Response;
const real = globalThis.fetch;
const json = (status: number, value: unknown) =>
  new Response(JSON.stringify(value), { status });

beforeEach(() => {
  calls = [];
  forgetRefusedKey();
  server = () => json(200, { by: 'server' });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname, search } = new URL(String(input));
    assert.equal(search, '');
    calls.push({
      method: init?.method ?? 'GET',
      path: pathname,
      headers: new Headers(init?.headers),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return pathname.startsWith('/api/v1/server/')
      ? server()
      : json(200, { by: 'guest' });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = real;
});

const ask = (ip = IP, more = {}) =>
  askOrder(KEY, LINK, ip, { timeoutMs: 1000, ...more });
const paths = () => calls.map((one) => one.path);

test('an order is asked for by the app’s server, with the key, the link and who asks', async () => {
  const answer = await ask();
  assert.deepEqual(await answer.json(), { by: 'server' });
  assert.deepEqual(paths(), [SERVER]);
  const { headers, method } = calls[0];
  assert.equal(method, 'GET');
  assert.equal(headers.get('authorization'), `Bearer ${KEY.token}`);
  assert.equal(headers.get('x-order-token'), LINK.token);
  assert.equal(headers.get('x-buyer-ip'), IP);
});

test('a press posts its own part of the order', async () => {
  await ask(IP, { path: '/downloads', body: { grantId: 'g', fileId: 'f' } });
  assert.deepEqual(paths(), [`${SERVER}/downloads`]);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers.get('content-type'), 'application/json');
  assert.deepEqual(calls[0].body, { grantId: 'g', fileId: 'f' });
});

test('what Buildbase says of the order is the answer, and isn’t asked twice', async () => {
  for (const [status, code] of [
    [404, 'ORDER_NOT_FOUND'],
    [403, 'DOWNLOAD_LIMIT_REACHED'],
    [403, 'INVOICE_BY_EMAIL'],
    [409, 'SLOT_UNAVAILABLE'],
    [429, 'GUEST_CHECKOUT_LIMITED'],
    [500, undefined],
  ] as const) {
    calls = [];
    server = () => json(status, { code });
    const answer = await ask();
    assert.equal(answer.status, status);
    // Still there to read.
    assert.equal(((await answer.json()) as { code?: string }).code, code);
    assert.deepEqual(paths(), [SERVER]);
  }
});

test('a key that may not ask yet falls back to the browser’s way, and isn’t tried each time', async () => {
  server = () => new Response('Unauthorized', { status: 401 });
  assert.deepEqual(await (await ask()).json(), { by: 'guest' });
  assert.deepEqual(paths(), [SERVER, GUEST]);
  // The key never goes with the browser's way, and the link always does.
  assert.equal(calls[1].headers.get('authorization'), null);
  assert.equal(calls[1].headers.get('x-order-token'), LINK.token);
  assert.equal(calls[1].headers.get('x-forwarded-for'), IP);

  await ask(IP, { path: '/booking/cancel', body: {} });
  assert.deepEqual(paths().slice(2), [`${GUEST}/booking/cancel`]);
});

test('a Buildbase without the route is asked the browser’s way', async () => {
  server = () => new Response('Not Found', { status: 404 });
  assert.deepEqual(await (await ask()).json(), { by: 'guest' });
  await ask();
  assert.deepEqual(paths(), [SERVER, GUEST, GUEST]);
});

test('an answer that names no reason is asked again once, and the key stays in use', async () => {
  server = () => json(404, { success: false, message: 'Not found' });
  await ask();
  await ask();
  assert.deepEqual(paths(), [SERVER, GUEST, SERVER, GUEST]);
});

test('with no visitor asking, only the browser’s way is used', async () => {
  await ask('');
  assert.deepEqual(paths(), [GUEST]);
  assert.equal(calls[0].headers.get('x-forwarded-for'), null);
});
