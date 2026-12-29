// A page's work stops when its visitor leaves (worker.mjs), and an answer
// that is read to the end arrives unchanged. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { stopWhenLeft } from './stop-when-left.ts';

const url = 'https://app.test/sites/1/edit?_rsc';

/**
 * A page as OpenNext sends it: its first part goes out at once, and its work
 * ends when the page has finished or the request's signal is raised.
 */
function page() {
  let ended = '';
  let finish = () => {};
  const answer = async (request: Request) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('first '));
        finish = () => {
          controller.enqueue(new TextEncoder().encode('last'));
          controller.close();
          ended = 'finished';
        };
      },
    });
    request.signal.addEventListener('abort', () => {
      ended = 'stopped';
    });
    return new Response(body, { status: 200 });
  };
  return { answer, finish: () => finish(), ended: () => ended };
}

test('the work stops when the visitor leaves', async () => {
  const { answer, ended } = page();
  const response = await stopWhenLeft(new Request(url), answer);
  const reader = response.body!.getReader();
  await reader.read();
  assert.equal(ended(), '');
  await reader.cancel('left');
  assert.equal(ended(), 'stopped');
});

test('an answer read to the end arrives whole, and nothing is stopped', async () => {
  const { answer, finish, ended } = page();
  const response = await stopWhenLeft(new Request(url), answer);
  finish();
  assert.equal(await response.text(), 'first last');
  assert.equal(ended(), 'finished');
});

test('the request and the answer keep all they carry', async () => {
  const response = await stopWhenLeft(
    new Request(url, { method: 'POST', body: 'words', headers: { rsc: '1' } }),
    async (request) => {
      assert.equal(request.url, url);
      assert.equal(request.method, 'POST');
      assert.equal(request.headers.get('rsc'), '1');
      const headers = new Headers({ 'x-kind': 'page' });
      headers.append('Set-Cookie', 'a=1; Path=/');
      headers.append('Set-Cookie', 'b=2; Path=/');
      return new Response(await request.text(), { status: 201, headers });
    }
  );
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('x-kind'), 'page');
  assert.deepEqual(response.headers.getSetCookie(), [
    'a=1; Path=/',
    'b=2; Path=/',
  ]);
  assert.equal(await response.text(), 'words');
});

test('an answer with no body is passed on as it is', async () => {
  const moved = new Response(null, { status: 307, headers: { location: '/' } });
  assert.equal(await stopWhenLeft(new Request(url), async () => moved), moved);
});

test('the Worker that is deployed is the one that listens', () => {
  const config = readFileSync('wrangler.jsonc', 'utf8');
  assert.match(config, /"main": "worker\.mjs"/);
});
