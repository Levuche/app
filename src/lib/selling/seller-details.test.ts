// Telling Buildbase who sells, when a page's seller details change (#1554).
// Every name and address here is MADE UP. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendSellerDetails } from './seller-details.ts';

const who = { legalName: 'Asha Rao', business: false };

/** One send to a made-up Buildbase; answers how it went and what was asked. */
async function sent(
  answer: () => Response,
  details: Parameters<typeof sendSellerDetails>[0]['who'] = who,
  sessionId: string | null = 'session-1'
) {
  const asked: { url: string; init: RequestInit }[] = [];
  const outcome = await sendSellerDetails({
    serverUrl: 'https://bb.example/',
    sessionId,
    workspaceId: 'w1',
    who: details,
    fetchFn: (async (url: string, init: RequestInit) => {
      asked.push({ url, init });
      return answer();
    }) as unknown as typeof fetch,
  });
  return { outcome, asked };
}
const refusal = (status: number, code: string) => () =>
  Response.json({ error: true, message: 'No', code }, { status });

test('the name, the kind and the address go to the seller, never an email', async () => {
  const { outcome, asked } = await sent(() => Response.json({}), {
    ...who,
    address: '1 Road',
  });
  assert.equal(outcome, 'sent');
  const [{ url, init }] = asked;
  assert.equal(
    url,
    'https://bb.example/api/v1/public/workspaces/w1/selling/contact'
  );
  assert.equal(init.method, 'PUT');
  assert.equal(
    (init.headers as Record<string, string>)['x-session-id'],
    'session-1'
  );
  assert.deepEqual(JSON.parse(String(init.body)), {
    legalName: 'Asha Rao',
    business: false,
    address: '1 Road',
  });
});

test('an address taken away is taken away there too', async () => {
  const { asked } = await sent(() => Response.json({}));
  assert.equal(JSON.parse(String(asked[0].init.body)).address, '');
});

test('no seller yet, or nobody asking: nothing to tell', async () => {
  for (const code of ['SELLER_NOT_FOUND', 'SELLING_UNAVAILABLE'])
    assert.equal((await sent(refusal(404, code))).outcome, 'not-needed', code);
});

test('a refusal, a fault or no answer is not sent', async (t) => {
  t.mock.method(console, 'error', () => {});
  assert.equal((await sent(refusal(403, 'FORBIDDEN'))).outcome, 'failed');
  assert.equal((await sent(refusal(404, 'OTHER'))).outcome, 'failed');
  assert.equal(
    (await sent(() => new Response('', { status: 502 }))).outcome,
    'failed'
  );
  assert.equal(
    (
      await sent(() => {
        throw new Error('down');
      })
    ).outcome,
    'failed'
  );
  const nobody = await sent(() => Response.json({}), who, null);
  assert.equal(nobody.outcome, 'failed');
  assert.equal(nobody.asked.length, 0);
});

test('what is logged names nobody', async (t) => {
  const logged: unknown[] = [];
  t.mock.method(console, 'error', (...said: unknown[]) => logged.push(said));
  await sent(refusal(403, 'FORBIDDEN'), { ...who, address: '1 Road' });
  assert.ok(logged.length);
  assert.doesNotMatch(JSON.stringify(logged), /Asha|Road|session-1/);
});
