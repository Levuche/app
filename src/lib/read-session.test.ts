// Who is signed in, asked by the browser (read-session.ts). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSession, SESSION_RETRY_MS } from './read-session.ts';

const answers = (...list: (unknown | Error)[]) => {
  const asked: string[] = [];
  return {
    asked,
    ask: async (path: string) => {
      asked.push(path);
      const next = list.shift();
      if (next instanceof Error) throw next;
      return { json: async () => next };
    },
  };
};
const waits = () => {
  const waited: number[] = [];
  return {
    waited,
    wait: async (ms: number) => {
      waited.push(ms);
    },
  };
};
const cutOff = () => new TypeError('Failed to fetch');

test('the session id is read from the app’s own route', async () => {
  const { ask, asked } = answers({ sessionId: 'abc' });
  assert.equal(await readSession({ ask, ...waits() }), 'abc');
  assert.deepEqual(asked, ['/api/auth/session']);
});

test('nobody signed in is null, with no second ask', async () => {
  for (const body of [{ sessionId: null }, { sessionId: '' }, {}, null]) {
    const { ask, asked } = answers(body);
    const { wait, waited } = waits();
    assert.equal(await readSession({ ask, wait }), null);
    assert.equal(asked.length, 1);
    assert.deepEqual(waited, []);
  }
});

test('an ask that was cut off is asked again, not read as signed out', async () => {
  const { ask, asked } = answers(cutOff(), cutOff(), { sessionId: 'abc' });
  const { wait, waited } = waits();
  assert.equal(await readSession({ ask, wait }), 'abc');
  assert.equal(asked.length, 3);
  assert.deepEqual(waited, [...SESSION_RETRY_MS]);
});

test('an answer that isn’t JSON is asked again too', async () => {
  const asked: number[] = [];
  const ask = async () => ({
    json: async () => {
      asked.push(1);
      if (asked.length === 1) throw new SyntaxError('Unexpected token');
      return { sessionId: 'abc' };
    },
  });
  assert.equal(await readSession({ ask, ...waits() }), 'abc');
});

test('three failed asks in a row give up, as a page that can’t reach the app', async () => {
  const { ask, asked } = answers(cutOff(), cutOff(), cutOff());
  await assert.rejects(readSession({ ask, ...waits() }), /Failed to fetch/);
  assert.equal(asked.length, 3);
});

test('a page that goes away while it waits never says anything', async () => {
  // The page's timers stop with it, so the pause never ends: the provider
  // hears neither a session nor "signed out", and keeps no address.
  const { ask, asked } = answers(cutOff(), { sessionId: 'abc' });
  const never = () => new Promise<void>(() => {});
  const said = await Promise.race([
    readSession({ ask, wait: never }).then(
      () => 'answered',
      () => 'threw'
    ),
    new Promise((done) => setTimeout(() => done('nothing'), 20)),
  ]);
  assert.equal(said, 'nothing');
  assert.equal(asked.length, 1);
});
