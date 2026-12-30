// Who hears about a page (#443): its owner and admins, read from Buildbase
// when a notice goes out. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_RECIPIENTS,
  noticeRecipients,
  paidCurrency,
} from './notice-recipients.ts';

const CONFIG = { serverUrl: 'https://api.example.com', token: 'org:secret' };

const answering = (body: unknown, status = 200) => {
  const asked: { url: string; init?: RequestInit }[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    asked.push({ url, init });
    return typeof body === 'string'
      ? new Response(body, { status })
      : Response.json(body, { status });
  }) as unknown as typeof fetch;
  return { asked, fetchFn };
};

const quietly = async (run: () => Promise<void>) => {
  const error = console.error;
  console.error = () => {};
  try {
    await run();
  } finally {
    console.error = error;
  }
};

test('the currency a workspace pays in, null when it has none or can’t be read', async () => {
  const read = (body: object, status = 200) =>
    paidCurrency(CONFIG, 'ws 1', answering(body, status).fetchFn);
  assert.equal(await read({ billingCurrency: 'INR' }), 'inr');
  assert.equal(await read({ billingCurrency: null }), null);
  assert.equal(await read({}), null);
  assert.equal(await read({ billingCurrency: 'inr' }, 403), null);
  const down = (async () => {
    throw new Error('network');
  }) as typeof fetch;
  assert.equal(await paidCurrency(CONFIG, 'ws 1', down), null);
});

test('the owner first, then each admin, once, read with the org key', async () => {
  const { asked, fetchFn } = answering({
    createdBy: 'u-2',
    users: [
      { _id: 'u-1', email: 'admin@example.com', role: 'admin' },
      { _id: 'u-2', email: 'owner@example.com', role: 'admin' },
      { _id: 'u-3', email: 'ADMIN2@example.com', role: 'admin' },
      { _id: 'u-4', email: 'admin@example.com', role: 'admin' },
    ],
  });
  assert.deepEqual(await noticeRecipients(CONFIG, 'ws 1', fetchFn), [
    'owner@example.com',
    'admin@example.com',
    'ADMIN2@example.com',
  ]);
  assert.equal(asked[0].url, 'https://api.example.com/api/workspaces/ws%201');
  assert.equal(
    (asked[0].init?.headers as Record<string, string>).authorization,
    'Bearer org:secret'
  );
});

test('editors, viewers and removed admins hear nothing', async () => {
  const { fetchFn } = answering({
    createdBy: { _id: 'u-1', email: 'owner@example.com' },
    users: [
      { _id: 'u-1', email: 'owner@example.com', role: 'admin' },
      { _id: 'u-2', email: 'editor@example.com', role: 'editor' },
      { _id: 'u-3', email: 'viewer@example.com', role: 'viewer' },
      { _id: 'u-4', email: 'gone@example.com', role: 'admin', deleted: true },
      { _id: 'u-5', email: 'not an address', role: 'admin' },
    ],
  });
  assert.deepEqual(await noticeRecipients(CONFIG, 'ws-1', fetchFn), [
    'owner@example.com',
  ]);
  // An admin taken off the team is no longer in Buildbase's list, so the
  // next notice skips them: nothing is kept between notices.
});

test('an owner with no address leaves the admins; at most five people', async () => {
  const { fetchFn } = answering({
    createdBy: null,
    users: Array.from({ length: 8 }, (_, n) => ({
      _id: `u-${n}`,
      email: `admin${n}@example.com`,
      role: 'admin',
    })),
  });
  const to = await noticeRecipients(CONFIG, 'ws-1', fetchFn);
  assert.equal(to.length, MAX_RECIPIENTS);
  assert.equal(to[0], 'admin0@example.com');
});

test('nobody when Buildbase can’t be read', async () => {
  await quietly(async () => {
    for (const [body, status] of [
      [{}, 401],
      ['not json at all', 200],
      [{ users: 'nope' }, 200],
    ] as const)
      assert.deepEqual(
        await noticeRecipients(CONFIG, 'ws-1', answering(body, status).fetchFn),
        []
      );
    const down = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    assert.deepEqual(await noticeRecipients(CONFIG, 'ws-1', down), []);
  });
});

test('a guest owner (#1109) is never sent anything: their address is a placeholder', async () => {
  const { fetchFn } = answering({
    createdBy: { _id: 'u-1', email: 'u-1@anonymous.invalid' },
    users: [
      { _id: 'u-1', email: 'u-1@anonymous.invalid', role: 'admin' },
      { _id: 'u-2', email: 'admin@example.com', role: 'admin' },
    ],
  });
  assert.deepEqual(await noticeRecipients(CONFIG, 'ws', fetchFn), [
    'admin@example.com',
  ]);
});
