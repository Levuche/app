// Telling Buildbase who sells, when a page's seller details change (#1554).
// Every name and address here is MADE UP. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readKnownDetails,
  sendSellerDetails,
  whatChanged,
  withKnownDetails,
} from './seller-details.ts';

const who = { legalName: 'Asha Rao', business: false };

/** One send to a made-up Buildbase; answers how it went and what was asked. */
async function sent(
  answer: () => Response,
  details: Parameters<typeof sendSellerDetails>[0]['changed'] = who,
  sessionId: string | null = 'session-1'
) {
  const asked: { url: string; init: RequestInit }[] = [];
  const outcome = await sendSellerDetails({
    serverUrl: 'https://bb.example/',
    sessionId,
    workspaceId: 'w1',
    changed: details,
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

test('only what changed goes, and nothing asks nobody', async () => {
  const { asked } = await sent(() => Response.json({}));
  assert.deepEqual(JSON.parse(String(asked[0].init.body)), who);
  const nothing = await sent(() => Response.json({}), {}, null);
  assert.equal(nothing.outcome, 'not-needed');
  assert.equal(nothing.asked.length, 0);
});

const none = { legalName: '', business: null, email: '', address: '' };
const invoice = { legalName: 'Asha Rao', address: '1 Road\nTown' };

test('an address on the invoice details is kept when the form has none', () => {
  // Read: the form shows it, and saving that form sends only what is new.
  const read = withKnownDetails(none, { ...invoice, business: null });
  assert.equal(read.shown.address, invoice.address);
  assert.deepEqual(
    whatChanged({ ...who, address: invoice.address }, read.known),
    { business: false }
  );
  // Not read: the address is left out, never sent empty.
  const unread = withKnownDetails(none, {});
  assert.deepEqual(whatChanged(who, unread.known), who);
});

test('an address taken away on purpose is taken away there too', () => {
  const { known } = withKnownDetails(none, { ...invoice, business: false });
  assert.deepEqual(whatChanged(who, known), { address: '' });
  const ours = { ...none, ...who, address: '1 Road' };
  assert.deepEqual(whatChanged(who, withKnownDetails(ours, {}).known), {
    address: '',
  });
});

test('a name corrected on the invoice details outlives a change of the email', () => {
  const ours = { ...none, ...who, email: 'a@example.com' };
  // Corrected before the form was opened: the form shows the new one.
  const later = withKnownDetails(ours, {
    ...who,
    legalName: 'Rao Studio',
    address: '',
  });
  assert.equal(later.shown.legalName, 'Rao Studio');
  assert.equal(later.shown.email, 'a@example.com');
  assert.deepEqual(
    whatChanged({ ...who, legalName: 'Rao Studio' }, later.known),
    {}
  );
  // Corrected while it was open: what it showed didn't change here.
  const open = withKnownDetails(ours, { ...who, address: '' });
  assert.deepEqual(whatChanged(who, open.known), {});
});

test('what was saved here and never arrived there is sent with the next save', () => {
  const ours = { ...none, ...who, address: '1 Road' };
  const { shown, known } = withKnownDetails(ours, {
    legalName: '',
    business: null,
    address: '',
  });
  assert.deepEqual(shown, ours);
  assert.deepEqual(whatChanged({ ...who, address: '1 Road' }, known), {
    ...who,
    address: '1 Road',
  });
});

test('the details Buildbase has are read as the person, and no answer is nothing known', async () => {
  const read = async (
    answer: () => Response,
    sessionId: string | null = 'session-1'
  ) => {
    const asked: string[] = [];
    const known = await readKnownDetails({
      serverUrl: 'https://bb.example/',
      sessionId,
      workspaceId: 'w1',
      fetchFn: (async (url: string) => {
        asked.push(url);
        return answer();
      }) as unknown as typeof fetch,
    });
    return { known, asked };
  };
  const has = (invoiceIssuer: unknown) => () =>
    Response.json({ invoiceIssuer });
  const full = await read(has({ ...invoice, business: true, taxId: 'X1' }));
  assert.deepEqual(full.known, { ...invoice, business: true });
  assert.deepEqual(full.asked, [
    'https://bb.example/api/v1/public/workspaces/w1/selling/invoicing',
  ]);
  // None there yet: known to be empty, so what's saved here goes.
  assert.deepEqual((await read(has(null))).known, {
    legalName: '',
    business: null,
    address: '',
  });
  // One our form can't hold isn't known, so a save never cuts it short.
  assert.deepEqual(
    (await read(has({ legalName: 'Asha Rao', address: 'x'.repeat(400) })))
      .known,
    { legalName: 'Asha Rao', business: null }
  );
  for (const answer of [
    refusal(404, 'SELLER_NOT_FOUND'),
    () => new Response('', { status: 502 }),
    () => Response.json([]),
    () => {
      throw new Error('down');
    },
  ])
    assert.deepEqual((await read(answer)).known, {});
  const nobody = await read(has(invoice), null);
  assert.deepEqual([nobody.known, nobody.asked], [{}, []]);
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
