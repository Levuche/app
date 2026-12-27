// Who sells (#1554), passed to Buildbase from Seller details: the call,
// each answer, and that nothing logged holds the details. Every name and
// address here is MADE UP. Run with `npm test`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { saveSellerDetails } from './seller-details.ts';

const DETAILS = {
  legalName: 'Made Up Studio',
  business: true,
  address: '1 Made Up Road\nTown',
};

/** Runs `run` with console.error caught; answers what it logged. */
async function logged(run: () => Promise<unknown>): Promise<string> {
  const lines: string[] = [];
  const was = console.error;
  console.error = (...args: unknown[]) => lines.push(args.join(' '));
  try {
    await run();
  } finally {
    console.error = was;
  }
  return lines.join('\n');
}

const answering = (status: number, body: unknown = {}, seen: Request[] = []) =>
  (async (url: string, init: RequestInit) => {
    seen.push(new Request(url, init));
    return Response.json(body, { status });
  }) as unknown as typeof fetch;

test('the details go to Buildbase as the creator, as a PUT', async () => {
  const seen: Request[] = [];
  const saved = await saveSellerDetails({
    serverUrl: 'https://bb.example/',
    sessionId: 'session-1',
    workspaceId: 'w1',
    details: DETAILS,
    fetchFn: answering(200, { ...DETAILS }, seen),
  });
  assert.deepEqual(saved, { kind: 'saved' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].method, 'PUT');
  assert.equal(
    seen[0].url,
    'https://bb.example/api/v1/public/workspaces/w1/selling/contact'
  );
  assert.equal(seen[0].headers.get('x-session-id'), 'session-1');
  assert.deepEqual(await seen[0].json(), DETAILS);
});

test('saving the same details twice is the same as once', async () => {
  const seen: Request[] = [];
  const fetchFn = answering(200, DETAILS, seen);
  const one = {
    serverUrl: 'https://bb.example',
    sessionId: 's',
    workspaceId: 'w1',
    details: DETAILS,
    fetchFn,
  };
  assert.deepEqual(await saveSellerDetails(one), { kind: 'saved' });
  assert.deepEqual(await saveSellerDetails(one), { kind: 'saved' });
  assert.equal(seen.length, 2);
  assert.deepEqual(await seen[1].json(), await seen[0].json());
});

test('each refusal is told apart, and none logs the details', async () => {
  const save = (fetchFn: typeof fetch, sessionId: string | null = 's') =>
    saveSellerDetails({
      serverUrl: 'https://bb.example',
      sessionId,
      workspaceId: 'w1',
      details: DETAILS,
      fetchFn,
    });
  // Not asked by the app, or no seller yet: nothing to correct.
  assert.deepEqual(
    await save(answering(404, { code: 'SELLING_UNAVAILABLE' })),
    {
      kind: 'not-yet',
    }
  );
  // A role that can't, or no session at all: refused, nothing sent.
  assert.deepEqual(await save(answering(403)), { kind: 'refused' });
  let called = false;
  assert.deepEqual(
    await save(
      (async () => {
        called = true;
        return Response.json({});
      }) as unknown as typeof fetch,
      null
    ),
    { kind: 'refused' }
  );
  assert.equal(called, false);
  // Bad input: the fields Buildbase names.
  assert.deepEqual(
    await save(
      answering(422, { code: 'SELLER_DETAILS_NEEDED', fields: ['legalName'] })
    ),
    { kind: 'fix', fields: ['legalName'] }
  );
  assert.deepEqual(
    await save(
      answering(422, {
        code: 'SELLER_DETAILS_NEEDED',
        details: { fields: ['address'] },
      })
    ),
    { kind: 'fix', fields: ['address'] }
  );
  // Buildbase down: try again.
  const said = await logged(async () => {
    assert.deepEqual(await save(answering(502)), { kind: 'down' });
    assert.deepEqual(
      await save((async () => {
        throw new Error('network');
      }) as unknown as typeof fetch),
      { kind: 'down' }
    );
  });
  assert.match(said, /"status":502/);
  for (const part of ['Made Up', 'Road', 'Town'])
    assert.equal(said.includes(part), false, part);
});
