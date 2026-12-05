// One Confirm on the request page (confirm-run.ts): it runs a waiting
// request once and notes what came of it, and every way it can stop short
// gives the page a named outcome, for any kind of request. Stand-ins for the
// store, the checks and the action. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Fresh } from './confirm.ts';
import { type ConfirmDeps, confirmRequest } from './confirm-run.ts';
import type { AgentRequest, RequestStatus } from './requests.ts';

const ID = 'a'.repeat(32);
const SEEN = 'seen-1';

function request(tool: string, status: RequestStatus = 'pending') {
  return {
    id: ID,
    userId: 'u1',
    clientId: 'c1',
    workspaceId: null,
    tool,
    group: 'manage',
    args: { name: 'Maya', handle: 'maya' },
    summary: 'Make a new page',
    basis: { handle: 'maya' },
    requestKey: 'k1',
    mode: 'ask',
    status,
    outcome: null,
    createdAt: '2026-12-05T10:00:00.000Z',
    expiresAt: '2026-12-06T10:00:00.000Z',
    decidedAt: null,
  } satisfies AgentRequest as AgentRequest;
}

class Refusal extends Error {
  code = 'conflict';
}

/** A request kept in memory, with hooks to make each step fail. */
function setup(
  tool = 'create_site',
  more: {
    status?: RequestStatus;
    fresh?: () => Promise<Fresh>;
    run?: () => Promise<Record<string, unknown>>;
    get?: () => Promise<never>;
    finishFails?: number;
    revoked?: boolean;
  } = {}
) {
  const kept = request(tool, more.status);
  const calls = { run: 0, finish: 0, logs: [] as string[] };
  let finishFails = more.finishFails ?? 0;
  const deps: ConfirmDeps = {
    store: {
      async get(id, userId) {
        if (more.get) return more.get();
        return id === kept.id && userId === kept.userId ? { ...kept } : null;
      },
      async claim(id, userId) {
        if (id !== kept.id || userId !== kept.userId) return false;
        if (kept.status !== 'pending') return false;
        kept.status = 'running';
        return true;
      },
      async finish(id, status, outcome) {
        calls.finish++;
        if (finishFails > 0) {
          finishFails--;
          throw new Error('D1 is busy');
        }
        if (id === kept.id && kept.status === 'running') {
          kept.status = status;
          kept.outcome = outcome;
        }
      },
      async cancelAgent() {
        if (kept.status === 'pending') kept.status = 'cancelled';
      },
    },
    revoked: async () => more.revoked ?? false,
    fresh:
      more.fresh ??
      (async (one) => ({
        ok: true,
        prepared: {
          workspaceId: null,
          args: one.args,
          summary: one.summary,
          basis: one.basis,
        },
        seen: SEEN,
        changed: [],
      })),
    async run() {
      calls.run++;
      const outcome = more.run
        ? await more.run()
        : { site_id: 'b'.repeat(24), address: 'https://maya.levuche.page' };
      const { checkout_url: checkout, ...rest } = outcome;
      return {
        kept: rest,
        checkout: typeof checkout === 'string' ? checkout : null,
      };
    },
    refusal: (error) =>
      error instanceof Refusal
        ? { code: error.code, message: error.message }
        : null,
    log: (message) => calls.logs.push(message),
  };
  const confirm = (seen = SEEN, userId = 'u1') =>
    confirmRequest(deps, { id: ID, userId, seen });
  return { kept, calls, confirm };
}

for (const tool of ['create_site', 'publish_draft', 'invite_to_team']) {
  test(`one Confirm runs a ${tool} request and it says done`, async () => {
    const { kept, calls, confirm } = setup(tool);
    assert.deepEqual(await confirm(), { kind: 'done', checkout: null });
    assert.equal(kept.status, 'done');
    assert.equal(calls.run, 1);
  });
}

test('a second press does nothing more', async () => {
  const { kept, calls, confirm } = setup();
  await confirm();
  assert.deepEqual(await confirm(), { kind: 'decided' });
  assert.equal(calls.run, 1);
  assert.equal(kept.status, 'done');
});

test('two presses at once run it once', async () => {
  const { calls, confirm } = setup();
  const answers = await Promise.all([confirm(), confirm()]);
  assert.equal(calls.run, 1);
  assert.deepEqual(answers.map((one) => one.kind).sort(), ['decided', 'done']);
});

test('an error before anything runs leaves it waiting, and says so', async () => {
  const broken = setup('create_site', {
    fresh: async () => {
      throw new Error('Buildbase is unreachable');
    },
  });
  assert.deepEqual(await broken.confirm(), { kind: 'error' });
  assert.equal(broken.kept.status, 'pending');
  assert.equal(broken.calls.run, 0);
  assert.equal(broken.calls.logs.length, 1);

  const unread = setup('create_site', {
    get: async () => {
      throw new Error('D1 is unreachable');
    },
  });
  assert.deepEqual(await unread.confirm(), { kind: 'error' });
  assert.equal(unread.calls.run, 0);
});

test('a page shown before a change runs nothing', async () => {
  const { kept, calls, confirm } = setup();
  assert.deepEqual(await confirm('seen-before'), { kind: 'changed' });
  assert.equal(kept.status, 'pending');
  assert.equal(calls.run, 0);
});

test('a request that can’t happen now runs nothing', async () => {
  const { kept, calls, confirm } = setup('create_site', {
    fresh: async () => ({ ok: false, message: 'maya.levuche.page is taken.' }),
  });
  assert.deepEqual(await confirm(), { kind: 'cant' });
  assert.equal(kept.status, 'pending');
  assert.equal(calls.run, 0);
});

test('a disconnected agent’s request ends instead', async () => {
  const { kept, calls, confirm } = setup('create_site', { revoked: true });
  assert.deepEqual(await confirm(), { kind: 'cancelled' });
  assert.equal(kept.status, 'cancelled');
  assert.equal(calls.run, 0);
});

test('a request that isn’t waiting, or isn’t theirs, runs nothing', async () => {
  const expired = setup('create_site', { status: 'expired' });
  assert.deepEqual(await expired.confirm(), { kind: 'decided' });
  const other = setup();
  assert.deepEqual(await other.confirm(SEEN, 'u2'), { kind: 'missing' });
  assert.equal(expired.calls.run + other.calls.run, 0);
});

test('an action’s refusal is kept in its own words', async () => {
  const { kept, confirm } = setup('create_site', {
    run: async () => {
      throw new Refusal('maya.levuche.page is taken. Try another.');
    },
  });
  assert.deepEqual(await confirm(), { kind: 'failed' });
  assert.equal(kept.status, 'failed');
  assert.deepEqual(kept.outcome, {
    error: 'conflict',
    message: 'maya.levuche.page is taken. Try another.',
  });
});

test('any other error is kept as failed and logged', async () => {
  const { kept, calls, confirm } = setup('create_site', {
    run: async () => {
      throw new Error('socket hang up');
    },
  });
  assert.deepEqual(await confirm(), { kind: 'failed' });
  assert.equal(kept.status, 'failed');
  assert.equal(kept.outcome?.message, 'Something went wrong in Levuche.');
  assert.equal(calls.logs.length, 1);
});

test('noting the outcome is tried again once', async () => {
  const { kept, calls, confirm } = setup('create_site', { finishFails: 1 });
  assert.deepEqual(await confirm(), { kind: 'done', checkout: null });
  assert.equal(calls.finish, 2);
  assert.equal(kept.status, 'done');
});

test('an action that ran is never called failed', async () => {
  const { kept, calls, confirm } = setup('create_site', { finishFails: 2 });
  assert.deepEqual(await confirm(), { kind: 'done', checkout: null });
  assert.equal(calls.run, 1);
  assert.notEqual(kept.status, 'failed');
  assert.equal(calls.logs.length, 1);
});

test('a buy hands back the checkout and never keeps it', async () => {
  const { kept, confirm } = setup('buy_site', {
    run: async () => ({
      checkout_started: true,
      checkout_url: 'https://checkout.example/pay',
    }),
  });
  assert.deepEqual(await confirm(), {
    kind: 'done',
    checkout: 'https://checkout.example/pay',
  });
  assert.deepEqual(kept.outcome, { checkout_started: true });
});
