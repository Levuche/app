// Who on the Levuche team may make a page a showcase (docs/ROLES.md): only
// someone who may edit it, unless it is a showcase already. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { type Membership, ROLE, ROLE_GRANTS } from './permissions.ts';
import { mayMakeShowcase } from './showcase-access.ts';

const WORKSPACE = '0123456789abcdef01234567';

/** A database that holds one page, or none. */
const holding = (showcaseFor?: string | null) =>
  ({
    prepare: () => ({
      bind: () => ({
        first: async () =>
          showcaseFor === undefined
            ? null
            : { workspaceId: WORKSPACE, showcaseFor },
      }),
    }),
  }) as unknown as D1Database;

const as = (role: string) => async (workspaceId: string) => {
  assert.equal(workspaceId, WORKSPACE);
  return {
    role,
    isOwner: false,
    permissions: [...(ROLE_GRANTS[role] ?? [])],
  } as Membership;
};
const refusing = (status: number) => async () => {
  throw Object.assign(new Error('Buildbase'), { status });
};
const neverAsked = async () => {
  throw new Error('Buildbase was asked');
};

test('a page they may edit can be made a showcase', async () => {
  for (const role of [ROLE.admin, ROLE.editor])
    assert.equal(await mayMakeShowcase(holding(null), 's', as(role)), true);
});

test('someone else’s page can’t, nor one they may only look at', async () => {
  assert.equal(await mayMakeShowcase(holding(null), 's', refusing(403)), false);
  assert.equal(await mayMakeShowcase(holding(null), 's', refusing(404)), false);
  assert.equal(
    await mayMakeShowcase(holding(null), 's', as(ROLE.viewer)),
    false
  );
});

test('a showcase already is any team member’s to work on', async () => {
  assert.equal(
    await mayMakeShowcase(holding('instagram:maya'), 's', neverAsked),
    true
  );
});

test('no such page is left to the caller’s own check', async () => {
  assert.equal(await mayMakeShowcase(holding(), 's', neverAsked), true);
});

test('Buildbase not answering is an error, never a yes', async () => {
  await assert.rejects(mayMakeShowcase(holding(null), 's', refusing(503)));
});
