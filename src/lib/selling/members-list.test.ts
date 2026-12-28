// Selling > Members (#386): Buildbase's subscriptions as the screen's rows.
// Every person and price here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../test/load-ui.ts';
import { soldTiers } from './member-tiers.ts';
import { memberRow, membersShown } from './members-list.ts';

const { readAllMembers } = await import('../selling.ts');

const ITEM = 'b'.repeat(24);
const SOLD = soldTiers([
  {
    itemId: ITEM,
    currency: 'usd',
    terms: {
      trialDays: 0,
      tiers: [
        {
          id: 't1',
          name: 'Fan',
          perks: [],
          month: { variantId: 'v1', priceId: 'p1', amount: 500 },
          year: { variantId: 'v2', priceId: 'p2', amount: 5000 },
        },
      ],
    },
  },
]);
const END = '2027-01-28T10:00:00.000Z';
let n = 0;
const sub = (more: Record<string, unknown> = {}) => ({
  _id: (++n).toString(16).padStart(24, '0'),
  orderId: 'c'.repeat(24),
  status: 'active',
  buyer: { type: 'guest', id: 'fan@example.com', name: 'Fay' },
  itemId: ITEM,
  itemTitle: 'The club',
  variantId: 'v1',
  variantLabel: 'Fan / Monthly',
  recurring: { interval: 'month' },
  currency: 'usd',
  amount: 500,
  currentPeriodEnd: END,
  cancelAtPeriodEnd: false,
  endsAt: null,
  endedAt: null,
  pendingChange: null,
  createdAt: '2026-12-28T10:00:00.000Z',
  ...more,
});
const row = (more: Record<string, unknown> = {}) => {
  const read = memberRow(sub(more), SOLD);
  assert.ok(read);
  return read;
};

test('a member’s row says who, which tier, and when they pay next', () => {
  const one = row();
  assert.equal(one.name, 'Fay');
  assert.equal(one.email, 'fan@example.com');
  assert.equal(one.tier, 'Fan');
  assert.equal(one.period, 'month');
  assert.equal(one.group, 'active');
  assert.equal(one.next, END);
  assert.equal(row({ variantId: 'v2' }).period, 'year');
  // A tier this page has no press for keeps Buildbase's own name.
  assert.equal(row({ variantId: 'v9' }).tier, 'Fan / Monthly');
  // Someone with an account shows the email Buildbase gives, never an id.
  assert.equal(row({ buyer: { type: 'user', id: 'user-1' } }).email, null);
});

test('how a member stands', () => {
  assert.equal(row({ status: 'trialing' }).group, 'trial');
  const failed = row({ status: 'past_due' });
  assert.deepEqual([failed.group, failed.next], ['payment-failed', null]);
  const ending = row({ cancelAtPeriodEnd: true });
  assert.deepEqual(
    [ending.group, ending.next, ending.ends],
    ['ending', null, END]
  );
  const ended = row({ status: 'ended', endedAt: END });
  assert.deepEqual([ended.group, ended.ends], ['ended', END]);
  assert.equal(
    row({ pendingChange: { to: { variantId: 'v1' } } }).movesTo,
    'Fan'
  );
  // A checkout nobody finished is no member, nor is what can't be read.
  assert.equal(memberRow(sub({ status: 'incomplete' }), SOLD), null);
  assert.equal(memberRow(sub({ amount: '500' }), SOLD), null);
  assert.equal(memberRow(null, SOLD), null);
});

test('the filters count each group, and ended ones go last', () => {
  const rows = [
    row({ status: 'ended', endedAt: END }),
    row(),
    row({ status: 'past_due' }),
  ];
  const all = membersShown(rows, undefined);
  assert.deepEqual(
    all.rows.map((one) => one.group),
    ['active', 'payment-failed', 'ended']
  );
  assert.equal(all.counts.ended, 1);
  assert.equal(membersShown(rows, 'payment-failed').rows.length, 1);
  assert.equal(membersShown(rows, 'made-up').group, '');
});

test('every page of members is read, as the person signed in', async () => {
  const asked: string[] = [];
  const read = (max: number, status = 200) =>
    readAllMembers({
      serverUrl: 'https://bb.test/',
      sessionId: 'made-up',
      workspaceId: 'ws 1',
      max,
      fetchFn: (async (url: string, init?: RequestInit) => {
        asked.push(url);
        assert.equal(new Headers(init?.headers).get('x-session-id'), 'made-up');
        const page = Number(new URL(url).searchParams.get('page'));
        return new Response(
          JSON.stringify({ docs: [sub(), sub()], hasNextPage: page < 3 }),
          { status }
        );
      }) as typeof fetch,
    });
  assert.deepEqual(
    [(await read(100)).members.length, (await read(100)).more],
    [6, false]
  );
  assert.match(
    asked[0],
    /^https:\/\/bb\.test\/api\/v1\/public\/workspaces\/ws%201\/sales\/subscriptions\?/
  );
  assert.equal((await read(2)).more, true);
  await assert.rejects(read(100, 500));
});
