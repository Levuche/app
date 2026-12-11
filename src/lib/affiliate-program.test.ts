// Finding the Levuche affiliate program in Buildbase (#571). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appProgramFrom, readAffiliateProgram } from './affiliate-program.ts';

const id = 'a'.repeat(24);
const program = (over: Record<string, unknown> = {}) => ({
  _id: id,
  owner: { type: 'app' },
  name: 'Levuche affiliate program',
  active: true,
  ...over,
});

test("finds the app's own active program, wrapped or not", () => {
  const want = { id, name: 'Levuche affiliate program' };
  assert.deepEqual(appProgramFrom({ data: { docs: [program()] } }), want);
  assert.deepEqual(appProgramFrom({ docs: [program()] }), want);
});

test('skips paused programs and sellers’ programs', () => {
  assert.equal(
    appProgramFrom({
      data: {
        docs: [
          program({ active: false }),
          program({ owner: { type: 'seller', id: 'b'.repeat(24) } }),
        ],
      },
    }),
    null
  );
  assert.deepEqual(
    appProgramFrom({
      data: {
        docs: [program({ active: false }), program({ _id: 'c'.repeat(24) })],
      },
    })?.id,
    'c'.repeat(24)
  );
});

test('nothing usable reads as no program', () => {
  for (const body of [null, {}, { data: { docs: 'x' } }, { docs: [{}] }])
    assert.equal(appProgramFrom(body), null);
  assert.equal(appProgramFrom({ docs: [program({ _id: 'nope' })] }), null);
});

test('asks Buildbase with the org key, and a failure reads as no program', async () => {
  let asked: { url: string; auth: string | null } | null = null;
  const ok = (async (url: URL, init?: RequestInit) => {
    asked = {
      url: String(url),
      auth: new Headers(init?.headers).get('authorization'),
    };
    return Response.json({ data: { docs: [program()] } });
  }) as unknown as typeof fetch;
  const found = await readAffiliateProgram({
    serverUrl: 'https://api.example/',
    token: 'org:secret',
    fetchFn: ok,
  });
  assert.equal(found?.id, id);
  assert.equal(
    asked!.url,
    'https://api.example/api/marketplace/affiliate-programs?owner=app&limit=20'
  );
  assert.equal(asked!.auth, 'Bearer org:secret');

  const refused = (async () =>
    new Response('no', { status: 403 })) as unknown as typeof fetch;
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.equal(
      await readAffiliateProgram({
        serverUrl: 'https://api.example',
        token: 'org:secret',
        fetchFn: refused,
      }),
      null
    );
  } finally {
    console.error = quiet;
  }
  assert.equal(
    await readAffiliateProgram({
      serverUrl: 'https://api.example',
      token: undefined,
    }),
    null
  );
});
