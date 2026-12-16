// Finding the Levuche affiliate program in Buildbase (#571). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appProgramFrom, readAffiliateProgram } from './affiliate-program.ts';

const id = 'a'.repeat(24);
const orgId = 'b'.repeat(24);
const program = (over: Record<string, unknown> = {}) => ({
  _id: id,
  owner: { type: 'app' },
  name: 'Levuche affiliate program',
  active: true,
  ...over,
});

test("takes the app's own active program, wrapped or not", () => {
  const want = { id, name: 'Levuche affiliate program', percent: null };
  assert.deepEqual(appProgramFrom(program(), id), want);
  assert.deepEqual(appProgramFrom({ data: program() }, id), want);
});

test('says the percent a percent program pays, and nothing for a fixed one', () => {
  assert.equal(
    appProgramFrom(program({ kind: 'percent', percentBps: 3000 }), id)?.percent,
    30
  );
  assert.equal(
    appProgramFrom(program({ kind: 'percent', percentBps: 1250 }), id)?.percent,
    12.5
  );
  for (const over of [
    { kind: 'fixed', fixedAmount: 500, percentBps: null },
    { kind: 'percent', percentBps: null },
    { kind: 'percent', percentBps: 0 },
    { kind: 'percent', percentBps: 20000 },
    { kind: 'percent', percentBps: '3000' },
  ])
    assert.equal(appProgramFrom(program(over), id)?.percent, null);
});

test('a paused program, a seller’s or another id is not the Levuche one', () => {
  assert.equal(appProgramFrom(program({ active: false }), id), null);
  assert.equal(
    appProgramFrom(program({ owner: { type: 'seller', id: orgId } }), id),
    null
  );
  assert.equal(appProgramFrom(program(), 'c'.repeat(24)), null);
});

test('nothing usable reads as no program', () => {
  for (const body of [null, {}, 'x', [program()], { data: 'x' }])
    assert.equal(appProgramFrom(body, id), null);
});

const quietly = async <T>(run: () => Promise<T>): Promise<T> => {
  const quiet = console.error;
  console.error = () => {};
  try {
    return await run();
  } finally {
    console.error = quiet;
  }
};

test('asks the guest route with no key, with the environment after the org', async () => {
  const asked: { url: string; auth: string | null }[] = [];
  const ok = (async (url: string, init?: RequestInit) => {
    asked.push({
      url: String(url),
      auth: new Headers(init?.headers).get('authorization'),
    });
    return Response.json(program());
  }) as unknown as typeof fetch;

  const dev = await readAffiliateProgram({
    serverUrl: 'https://api.example/',
    orgId,
    environment: 'abcdefgh',
    programId: ` ${id} `,
    fetchFn: ok,
  });
  assert.equal(dev?.id, id);
  const production = await readAffiliateProgram({
    serverUrl: 'https://api.example',
    orgId,
    programId: id,
    fetchFn: ok,
  });
  assert.equal(production?.id, id);
  assert.deepEqual(asked, [
    {
      url: `https://api.example/api/v1/guest/${orgId}-abcdefgh/affiliate-programs/${id}`,
      auth: null,
    },
    {
      url: `https://api.example/api/v1/guest/${orgId}/affiliate-programs/${id}`,
      auth: null,
    },
  ]);
});

test('no id, a bad id, a refusal or a failure reads as no program', async () => {
  let calls = 0;
  const never = (async () => {
    calls += 1;
    return Response.json(program());
  }) as unknown as typeof fetch;
  for (const programId of [undefined, '', 'nope'])
    assert.equal(
      await readAffiliateProgram({
        serverUrl: 'https://api.example',
        orgId,
        programId,
        fetchFn: never,
      }),
      null
    );
  assert.equal(
    await readAffiliateProgram({
      serverUrl: 'https://api.example',
      orgId: '',
      programId: id,
      fetchFn: never,
    }),
    null
  );
  assert.equal(calls, 0);

  const notFound = (async () =>
    Response.json(
      { code: 'PROGRAM_NOT_FOUND' },
      { status: 404 }
    )) as unknown as typeof fetch;
  const broken = (async () => {
    throw new Error('offline');
  }) as unknown as typeof fetch;
  for (const fetchFn of [notFound, broken])
    assert.equal(
      await quietly(() =>
        readAffiliateProgram({
          serverUrl: 'https://api.example',
          orgId,
          programId: id,
          fetchFn,
        })
      ),
      null
    );
});
