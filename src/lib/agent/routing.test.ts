// Who an agent's request waits on, who sees it and who may confirm it
// (#786): routing.ts and waiting.ts, and what the agent is told
// (held.ts requestAnswer). Run with `npm test`.
import '../../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AgentRequest } from './requests.ts';
import {
  cleanAgentName,
  mayApprove,
  mayDecline,
  maySee,
  REQUEST_HOURS,
  requestHours,
  type Seat,
  SELLING_REQUEST_HOURS,
  waitingOnFor,
  type WaitingOn,
  waitingWords,
} from './routing.ts';
import { sectionOf, toConfirm, waitingItems } from './waiting.ts';

const OWNER: Seat = { isOwner: true, canSell: true };
const ADMIN: Seat = { isOwner: false, canSell: true };
const EDITOR: Seat = { isOwner: false, canSell: false };
const WS = 'a'.repeat(24);

function request(
  waitingOn: WaitingOn,
  more: Partial<AgentRequest> = {}
): AgentRequest {
  return {
    id: 'b'.repeat(32),
    userId: 'editor',
    clientId: 'c1',
    workspaceId: WS,
    tool: 'accept_seller_terms',
    group: 'selling',
    args: {},
    summary: 'Agree to the Seller terms for maya.levuche.page',
    basis: {},
    requestKey: 'k1',
    mode: 'ask',
    status: 'pending',
    outcome: null,
    createdAt: '2026-12-05T10:00:00.000Z',
    expiresAt: '2026-12-12T10:00:00.000Z',
    decidedAt: null,
    waitingOn,
    waitingOutside: null,
    agentName: null,
    decidedBy: null,
    ...more,
  };
}

test('a request waits on its creator unless only someone else may decide', () => {
  assert.equal(waitingOnFor(undefined, EDITOR), 'you');
  assert.equal(waitingOnFor('owner', OWNER), 'you');
  assert.equal(waitingOnFor('owner', ADMIN), 'owner');
  assert.equal(waitingOnFor('owner', EDITOR), 'owner');
  assert.equal(waitingOnFor('owner_or_admin', ADMIN), 'you');
  assert.equal(waitingOnFor('owner_or_admin', OWNER), 'you');
  assert.equal(waitingOnFor('owner_or_admin', EDITOR), 'owner_or_admin');
});

test('an owner-only request is hidden from an admin and has no Confirm for its creator', () => {
  const owners = request('owner');
  const admin = { userId: 'admin', seat: ADMIN };
  const editor = { userId: 'editor', seat: EDITOR };
  const owner = { userId: 'owner', seat: OWNER };
  assert.equal(maySee(owners, admin), false);
  assert.equal(mayApprove(owners, admin), false);
  assert.equal(mayDecline(owners, admin), false);
  assert.equal(maySee(owners, editor), true);
  assert.equal(mayApprove(owners, editor), false);
  assert.equal(mayDecline(owners, editor), true);
  assert.equal(waitingWords(owners, editor), 'Waiting for the page owner');
  assert.equal(mayApprove(owners, owner), true);
  assert.equal(waitingWords(owners, owner), 'Waiting for you');
});

test('an owner-or-admin request reaches owners and admins only', () => {
  const sale = request('owner_or_admin', { tool: 'put_on_sale' });
  assert.equal(mayApprove(sale, { userId: 'admin', seat: ADMIN }), true);
  assert.equal(mayApprove(sale, { userId: 'owner', seat: OWNER }), true);
  assert.equal(maySee(sale, { userId: 'other', seat: EDITOR }), false);
  assert.equal(maySee(sale, { userId: 'gone', seat: null }), false);
  assert.equal(
    waitingWords(sale, { userId: 'editor', seat: EDITOR }),
    'Waiting for an owner or admin'
  );
});

test('a request that waits on its creator stays theirs alone', () => {
  const own = request('you', { group: 'live', tool: 'publish_draft' });
  assert.equal(mayApprove(own, { userId: 'editor', seat: null }), true);
  assert.equal(maySee(own, { userId: 'owner', seat: OWNER }), false);
});

test('selling and launch requests wait 7 days, others 24 hours', () => {
  assert.equal(requestHours({ group: 'selling' }), SELLING_REQUEST_HOURS);
  assert.equal(requestHours({ group: 'live', launch: true }), 7 * 24);
  assert.equal(requestHours({ group: 'live' }), REQUEST_HOURS);
  assert.equal(requestHours({ group: 'team' }), 24);
});

test('an agent’s name is kept short, on one line, or not at all', () => {
  assert.equal(cleanAgentName('Claude'), 'Claude');
  assert.equal(cleanAgentName('  Chat\nGPT  '), 'Chat GPT');
  assert.equal(cleanAgentName('x'.repeat(200))?.length, 80);
  assert.equal(cleanAgentName('   '), null);
  assert.equal(cleanAgentName(42), null);
});

test('each person sees the requests they may decide first, then their own', () => {
  const owners = request('owner', { id: '1'.repeat(32) });
  const sale = request('owner_or_admin', {
    id: '2'.repeat(32),
    tool: 'put_on_sale',
    args: { section_id: 'shop-1' },
  });
  const theirs = request('you', {
    id: '3'.repeat(32),
    userId: 'admin',
    group: 'live',
  });
  const done = request('owner', { id: '4'.repeat(32), status: 'done' });
  const all = [owners, sale, theirs, done];

  const admin = waitingItems(all, 'admin', ADMIN);
  assert.deepEqual(
    admin.map((item) => [item.id, item.canConfirm]),
    [
      [sale.id, true],
      [theirs.id, true],
    ]
  );
  assert.equal(admin[0].sectionId, 'shop-1');
  assert.equal(admin[0].groupName, 'Store');

  const editor = waitingItems(all, 'editor', new Map([[WS, EDITOR]]));
  assert.deepEqual(
    editor.map((item) => [item.id, item.canConfirm, item.words]),
    [
      [owners.id, false, 'Waiting for the page owner'],
      [sale.id, false, 'Waiting for an owner or admin'],
    ]
  );
  assert.equal(toConfirm(editor), 0);
  assert.equal(toConfirm(waitingItems(all, 'owner', OWNER)), 2);
});

test('a section is named only by a plain id', () => {
  assert.equal(sectionOf({ args: { block_id: 'b-1' } }), 'b-1');
  assert.equal(sectionOf({ args: { section_id: '<x>' } }), null);
  assert.equal(sectionOf({ args: {} }), null);
});

test('the agent is told who a request waits on, and what still runs outside', async () => {
  const { requestAnswer } = await import('./held.ts');
  const routed = requestAnswer(request('owner'));
  assert.ok('waiting_on' in routed && routed.waiting_on === 'owner');
  assert.equal(routed.status, 'waiting_for_owner');
  assert.ok('confirm_url' in routed);
  const own = requestAnswer(request('you'));
  assert.ok('waiting_on' in own && own.waiting_on === 'you');
  assert.equal(own.status, 'waiting_for_creator');
  const stripe = requestAnswer(
    request('you', { status: 'done', waitingOutside: 'stripe' })
  );
  assert.equal(stripe.status, 'waiting_on_stripe');
  assert.ok(!('waiting_on' in stripe));
  const done = requestAnswer(request('you', { status: 'done' }));
  assert.equal(done.status, 'done');
  // Decided, so it waits on nobody.
  for (const status of ['done', 'declined'] as const)
    assert.ok(!('waiting_on' in requestAnswer(request('you', { status }))));
});
