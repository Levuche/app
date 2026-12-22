import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readBodyUpTo } from './read-body.ts';

/** A request whose body comes in chunks, with no Content-Length. */
function streamed(chunks: number[], pulled: { count: number }) {
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i === chunks.length) return controller.close();
      pulled.count++;
      controller.enqueue(new Uint8Array(chunks[i++]).fill(7));
    },
  });
  return new Request('https://app.example/upload', {
    method: 'PUT',
    body,
    duplex: 'half',
  } as RequestInit);
}

test('a body within the limit is read whole', async () => {
  const pulled = { count: 0 };
  const body = await readBodyUpTo(streamed([3, 4], pulled), 10);
  assert.deepEqual(body, new Uint8Array(7).fill(7));
});

test('a body exactly at the limit is kept', async () => {
  const body = await readBodyUpTo(streamed([5, 5], { count: 0 }), 10);
  assert.equal(body?.byteLength, 10);
});

test('a body with no length stops being read once past the limit', async () => {
  const pulled = { count: 0 };
  const chunks = Array.from({ length: 1000 }, () => 4);
  assert.equal(await readBodyUpTo(streamed(chunks, pulled), 10), null);
  assert.ok(pulled.count < 10, `read ${pulled.count} chunks`);
});

test('a declared length over the limit is refused before reading', async () => {
  const request = new Request('https://app.example/upload', {
    method: 'PUT',
    body: 'x'.repeat(20),
    headers: { 'content-length': '20' },
  });
  assert.equal(await readBodyUpTo(request, 10), null);
});

test('a request with no body is empty', async () => {
  const request = new Request('https://app.example/upload', { method: 'PUT' });
  assert.deepEqual(await readBodyUpTo(request, 10), new Uint8Array(0));
});
