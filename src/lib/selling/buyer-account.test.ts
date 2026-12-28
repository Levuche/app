import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  boughtFrom,
  fanLinkTo,
  pageNumber,
  sharesFrom,
} from './buyer-account.ts';

const ID = 'a'.repeat(24);
const order = (more: Record<string, unknown> = {}) => ({
  _id: ID,
  token: 'tok_made_up',
  checkout: 'complete',
  paymentStatus: 'paid',
  paidAt: '2026-12-01T10:00:00Z',
  seller: { subject: { type: 'workspace', id: 'ws' }, displayName: 'Maya' },
  buyer: { type: 'guest', email: 'fan@example.com' },
  currency: 'USD',
  total: 500,
  refunded: 0,
  lines: [{ itemId: 'i', itemTitle: 'Wallpapers', typeKey: 'download' }],
  ...more,
});
const at = {
  workspaceId: 'ws',
  orderPath: '/maya/order',
  membershipPath: '/maya/account/membership',
};

test('an order becomes a row that opens its own page', () => {
  const read = boughtFrom(
    { docs: [order()], total: 1, page: 1, limit: 20 },
    at
  );
  assert.deepEqual(read, {
    bought: [
      {
        title: 'Wallpapers',
        kind: 'download',
        standing: 'paid',
        paidAt: '2026-12-01T10:00:00.000Z',
        total: { amount: 500, currency: 'usd' },
        href: `/maya/order?order=${ID}&token=tok_made_up`,
      },
    ],
    more: false,
  });
});

test('each kind of thing sold is told apart, and new ones still show', () => {
  const kinds = [
    'free-download',
    'call',
    'service',
    'physical',
    'tip',
    'constructor',
  ].map(
    (typeKey) =>
      boughtFrom(
        { docs: [order({ lines: [{ itemTitle: 'X', typeKey }] })] },
        at
      )!.bought[0].kind
  );
  assert.deepEqual(kinds, [
    'download',
    'call',
    'service',
    'shipped',
    'tip',
    'other',
  ]);
});

test('another seller’s order, or one with no way to open it, is left out', () => {
  const read = boughtFrom(
    {
      docs: [
        order({ seller: { subject: { type: 'workspace', id: 'other' } } }),
        order({ token: undefined }),
        order({ token: 'x"><script>' }),
        null,
      ],
      total: 45,
      page: 2,
      limit: 20,
    },
    at
  );
  assert.deepEqual(read, { bought: [], more: true });
});

test('no answer is not an empty list', () => {
  assert.equal(boughtFrom(null, at), null);
  assert.equal(boughtFrom({ message: 'no' }, at), null);
  assert.deepEqual(
    boughtFrom({ success: true, data: { docs: [] } }, at)?.bought,
    []
  );
});

test('a fan sees only this page’s programs', () => {
  const row = (programId: string) => ({
    programId,
    code: 'FAN10',
    status: 'active',
    totals: [{ currency: 'usd', pending: 100, approved: 0, paid: 0 }],
  });
  const answer = { docs: [row('p1'), row('p9')] };
  assert.deepEqual(sharesFrom(answer, ['p1', 'p2']), [
    {
      programId: 'p1',
      code: 'FAN10',
      status: 'active',
      totals: [{ currency: 'usd', held: 100, ready: 0, paid: 0 }],
    },
  ]);
  assert.equal(sharesFrom(null, ['p1']), null);
});

test('a fan’s link and the page of the list', () => {
  assert.equal(
    fanLinkTo('https://maya.levuche.page/', 'FAN10'),
    'https://maya.levuche.page/?ref=FAN10'
  );
  const page = (query: string) =>
    pageNumber(new URL(`https://maya.levuche.page/account${query}`));
  assert.equal(page(''), 1);
  assert.equal(page('?page=3'), 3);
  assert.equal(page('?page=0'), 1);
  assert.equal(page('?page=-2'), 1);
  assert.equal(page('?page=99999'), 1);
});
