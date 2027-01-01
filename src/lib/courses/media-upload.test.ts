// Sending a file from the browser, with connections that are lost on the
// way. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mediaStatus, type UploadTools, uploadMedia } from './media-upload.ts';

const KB = 1024;
const file = (bytes: number, name = 'made-up.mp4') =>
  new File([new Uint8Array(bytes)], name);
const media = { id: 'm1', status: 'processing' };

/** The app: starts an upload of this kind, and takes "it's sent". */
function app(how: 'parts' | 'whole', more: { finish?: object[] } = {}) {
  const asked: string[] = [];
  const answers = [...(more.finish ?? [])];
  const send = (async (address: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? 'GET'} ${address}`);
    if (address.endsWith('/courses/media'))
      return Response.json({
        ok: true,
        media,
        upload: { how, url: 'https://host.example/up', partBytes: 256 * KB },
      });
    return Response.json(answers.shift() ?? { ok: true, media });
  }) as typeof fetch;
  return { send, asked };
}

/** A host that keeps what arrives, and loses the sends it's told to. */
function host(all: number, lose: (n: number) => 'before' | 'after' | null) {
  let has = 0;
  let n = 0;
  const ranges: string[] = [];
  const put: NonNullable<UploadTools['put']> = async (
    _url,
    body,
    { headers }
  ) => {
    const range = headers!['Content-Range'];
    ranges.push(range);
    const lost = range.startsWith('bytes */') ? null : lose(n++);
    if (lost === 'before') throw new Error('lost');
    const from = /^bytes (\d+)-/.exec(range);
    if (from) {
      assert.equal(Number(from[1]), has, 'goes on where the host is');
      has += body.size;
    }
    if (lost === 'after') throw new Error('lost');
    return has >= all
      ? { status: 200, range: null, body: '' }
      : { status: 308, range: has ? `bytes=0-${has - 1}` : null, body: '' };
  };
  return { put, ranges, has: () => has };
}
const quick = {
  wait: async () => undefined,
  seconds: async () => 90,
};

test('a video goes in parts, and on after each lost connection', async () => {
  const size = 1000 * KB;
  const { send, asked } = app('parts');
  // One never arrived; of another only the answer was lost.
  const there = host(size, (n) =>
    n === 1 ? 'before' : n === 3 ? 'after' : null
  );
  const steps: number[] = [];
  const answer = await uploadMedia(
    'ws',
    file(size),
    { kind: 'video', onProgress: (sent) => void steps.push(sent) },
    { ...quick, send, put: there.put }
  );
  assert.ok(answer.ok);
  assert.equal(there.has(), size);
  assert.equal(
    there.ranges.filter((one) => one === `bytes */${size}`).length,
    2
  );
  assert.equal(steps.at(-1), size);
  assert.deepEqual(asked, [
    'POST /api/sites/ws/courses/media',
    'POST /api/sites/ws/courses/media/m1',
  ]);
});

test('it gives up in the end, and says so in words', async () => {
  const { send, asked } = app('parts');
  let waits = 0;
  const answer = await uploadMedia(
    'ws',
    file(KB),
    { kind: 'video' },
    {
      ...quick,
      send,
      wait: async () => void waits++,
      put: async () => Promise.reject(new Error('lost')),
    }
  );
  assert.ok(!answer.ok && answer.reason === 'stopped' && answer.words);
  assert.equal(waits, 5);
  assert.equal(asked.length, 1);
  // A host that says "go on" for ever without taking anything.
  let puts = 0;
  const stuck = await uploadMedia(
    'ws',
    file(KB),
    { kind: 'video' },
    {
      ...quick,
      send,
      put: async () => {
        puts++;
        return { status: 308, range: null, body: '' };
      },
    }
  );
  assert.ok(!stuck.ok);
  assert.ok(puts < 10);
});

test('a host that doesn’t let the page read how much it has', async () => {
  const size = 700 * KB;
  const { send } = app('parts');
  const there = host(size, () => null);
  const answer = await uploadMedia(
    'ws',
    file(size),
    { kind: 'video' },
    {
      ...quick,
      send,
      put: async (...all) => ({ ...(await there.put(...all)), range: null }),
    }
  );
  assert.ok(answer.ok);
  assert.equal(there.ranges.length, 3);
});

test('stopping it stops it', async () => {
  const { send } = app('parts');
  const stop = new AbortController();
  const there = host(1000 * KB, () => null);
  const answer = await uploadMedia(
    'ws',
    file(1000 * KB),
    { kind: 'video', signal: stop.signal, onProgress: () => stop.abort() },
    { ...quick, send, put: there.put }
  );
  assert.ok(!answer.ok && answer.reason === 'stopped');
  assert.equal(there.ranges.length, 1);
});

test('other files go whole, and the app’s own reasons are passed on', async () => {
  const { send } = app('whole', {
    finish: [
      { ok: false, reason: 'try-again', words: 'x' },
      { ok: true, media },
    ],
  });
  let puts = 0;
  const sent = await uploadMedia(
    'ws',
    file(10, 'a.pdf'),
    { kind: 'pdf' },
    {
      ...quick,
      send,
      put: async (_url, body, { headers }) => {
        assert.equal(headers, undefined);
        assert.equal(body.size, 10);
        if (puts++ === 0) throw new Error('lost');
        return { status: 200, range: null, body: '' };
      },
    }
  );
  assert.ok(sent.ok);
  assert.equal(puts, 2);
  const refused = await uploadMedia(
    'ws',
    file(10, 'a.pdf'),
    { kind: 'pdf' },
    {
      ...quick,
      send,
      put: async () => ({
        status: 422,
        range: null,
        body: JSON.stringify({ ok: false, reason: 'too-big', words: 'Big.' }),
      }),
    }
  );
  assert.deepEqual(refused, { ok: false, reason: 'too-big', words: 'Big.' });
});

test('an answer that isn’t the app’s is "try again", never a crash', async () => {
  const send = (async () => new Response('<html>')) as unknown as typeof fetch;
  const answer = await uploadMedia(
    'ws',
    file(1),
    { kind: 'video' },
    { ...quick, send }
  );
  assert.ok(!answer.ok && answer.reason === 'try-again');
  assert.deepEqual(await mediaStatus('ws', ['a'], send), []);
  assert.deepEqual(await mediaStatus('ws', [], send), []);
});
