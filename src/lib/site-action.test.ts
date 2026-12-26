// The guard every server action on a page goes through (site-action.ts,
// #436): it loads the page named by the action's arguments once, runs the
// action only when the person may take it, and otherwise answers the
// action's own refusal in WHO_CAN's words. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emailFirst, GUEST_WORDS } from './guest.ts';
import { meets, type Membership, type Need, WHO_CAN } from './permissions.ts';
import {
  fromFirst,
  fromForm,
  guardWith,
  refusedAsMessage,
  refusedByThrowing,
  TOO_FAST,
} from './site-action.ts';

/** A stand-in getSite: one membership per workspace, and the ids asked for. */
function pages(people: Record<string, Membership>) {
  const asked: string[] = [];
  const load = async (workspaceId: string) => {
    asked.push(workspaceId);
    const me = people[workspaceId] ?? {};
    return { workspaceId, may: (need: Need) => meets(me, need) };
  };
  return { asked, guard: guardWith(load) };
}

/** A form-state action's answer, as the dashboard's are. */
type Saved = { ok: boolean; message: string };

const form = (workspaceId: string) => {
  const data = new FormData();
  data.set('workspaceId', workspaceId);
  return data;
};

test('runs the action with the page it read, for someone who may', async () => {
  const { asked, guard } = pages({
    a: { role: 'editor', permissions: ['app:site:edit'] },
  });
  const save = guard(
    'edit',
    { workspace: fromForm, refused: refusedAsMessage },
    async (access, _previous: null, data: FormData): Promise<Saved> => ({
      ok: true,
      message: `${access.workspaceId} ${data.get('workspaceId')}`,
    })
  );
  assert.deepEqual(await save(null, form('a')), { ok: true, message: 'a a' });
  assert.deepEqual(asked, ['a']);
});

test('refuses in WHO_CAN’s words and never runs the action', async () => {
  const { guard } = pages({ a: { role: 'viewer', permissions: [] } });
  let ran = false;
  const save = guard(
    'edit',
    { workspace: fromForm, refused: refusedAsMessage },
    async (access, previous: null, data: FormData): Promise<Saved> => {
      ran = true;
      return { ok: true, message: `${access.workspaceId}${previous}${data}` };
    }
  );
  assert.deepEqual(await save(null, form('a')), {
    ok: false,
    message: WHO_CAN.edit,
  });
  assert.equal(ran, false);
});

test('admins pass whatever the list says, the owner-only actions need the owner', async () => {
  const { guard } = pages({
    admin: { role: 'admin', permissions: [] },
    owner: { role: 'admin', isOwner: true, permissions: [] },
  });
  const remove = guard(
    'delete',
    { workspace: fromFirst, refused: (message) => message },
    async (access, workspaceId: string) =>
      `${access.workspaceId === workspaceId ? 'deleted' : 'wrong page'}`
  );
  assert.equal(await remove('admin'), WHO_CAN.delete);
  assert.equal(await remove('owner'), 'deleted');
  const rename = guard(
    'manage',
    { workspace: fromFirst, refused: (message) => message },
    async (access, workspaceId: string) =>
      `${access.workspaceId === workspaceId ? 'renamed' : 'wrong page'}`
  );
  assert.equal(await rename('admin'), 'renamed');
});

test('someone not on the team is refused, and a plain form action throws', async () => {
  const { guard } = pages({});
  const publish = guard(
    'publish',
    { workspace: fromForm, refused: refusedByThrowing },
    async (access, data: FormData) =>
      `${access.workspaceId} ${data.get('workspaceId')}`
  );
  await assert.rejects(publish(form('nobody')), { message: WHO_CAN.publish });
});

test('the refusal can answer with what the person typed', async () => {
  const { guard } = pages({ a: { role: 'viewer', permissions: [] } });
  const change = guard(
    'manage',
    {
      workspace: fromForm,
      refused: (failed, _previous: unknown, data: FormData) => ({
        handle: String(data.get('handle')),
        failed,
      }),
    },
    async (access, previous: unknown, data: FormData) => ({
      handle: `${access.workspaceId}${previous}${data.get('handle')}`,
      failed: '',
    })
  );
  const data = form('a');
  data.set('handle', 'bakery');
  assert.deepEqual(await change(null, data), {
    handle: 'bakery',
    failed: WHO_CAN.manage,
  });
});

test('a form without a page id asks for the empty id, which getSite refuses', async () => {
  assert.equal(fromForm(null, new FormData()), '');
  assert.equal(fromForm('not a form'), '');
});

test('a refusal, and only a refusal, redraws the screen (#437)', async () => {
  let redrawn = 0;
  const load = async (workspaceId: string) => ({
    workspaceId,
    may: () => workspaceId === 'mine',
  });
  const guard = guardWith(load, { onRefused: () => (redrawn += 1) });
  const rename = guard(
    'edit',
    { workspace: fromFirst, refused: refusedAsMessage },
    async (access, workspaceId: string) => ({
      ok: access.workspaceId === workspaceId,
      message: '',
    })
  );
  assert.equal((await rename('mine')).ok, true);
  assert.equal(redrawn, 0);
  assert.equal((await rename('lowered')).ok, false);
  assert.equal(redrawn, 1);
});

test('someone saving too fast is refused in words, and nothing runs', async () => {
  const editor = { role: 'editor', permissions: ['app:site:edit'] };
  let asked = 0;
  let ran = 0;
  const guard = guardWith(
    async (workspaceId: string) => ({
      workspaceId,
      may: (need: Need) => meets(editor, need),
    }),
    {
      tooFast: async () => {
        asked += 1;
        return true;
      },
    }
  );
  const save = guard(
    'edit',
    { workspace: fromForm, refused: refusedAsMessage },
    async (_access, _previous: null, _data: FormData): Promise<Saved> => {
      ran += 1;
      return { ok: true, message: 'saved' };
    }
  );
  assert.deepEqual(await save(null, form('a')), {
    ok: false,
    message: TOO_FAST,
  });
  assert.equal(ran, 0);
  // An action that can only throw isn't limited: it would show an error page.
  const publish = guard(
    'edit',
    { workspace: fromForm, refused: refusedByThrowing },
    async (_access, _data: FormData) => {
      ran += 1;
    }
  );
  await publish(form('a'));
  assert.equal(ran, 1);
  assert.equal(asked, 1);
});

test('the save limit is only asked of someone who may take the action', async () => {
  let asked = 0;
  const guard = guardWith(
    async (workspaceId: string) => ({ workspaceId, may: () => false }),
    {
      tooFast: async () => {
        asked += 1;
        return true;
      },
    }
  );
  const save = guard(
    'edit',
    { workspace: fromForm, refused: refusedAsMessage },
    async (_access, _previous: null, _data: FormData): Promise<Saved> => ({
      ok: true,
      message: 'saved',
    })
  );
  assert.deepEqual(await save(null, form('a')), {
    ok: false,
    message: WHO_CAN.edit,
  });
  assert.equal(asked, 0);
});

test('a guest is told to give an email first, and nothing is saved (#1275)', async () => {
  // The guard as the dashboard binds it, for an owner who is a guest or not.
  const guardFor = (guest: boolean) =>
    guardWith(
      async (workspaceId: string) => ({
        workspaceId,
        guest,
        may: (need: Need) =>
          meets({ role: 'admin', isOwner: true, permissions: [] }, need),
      }),
      { needsEmail: emailFirst }
    );
  let ran = 0;
  const save = (guest: boolean, action: 'sell' | 'connectPayouts' | 'edit') =>
    guardFor(guest)(
      action,
      { workspace: fromForm, refused: refusedAsMessage },
      async (access, data: FormData): Promise<Saved> => {
        ran += 1;
        return { ok: true, message: `${access.workspaceId}${data}` };
      }
    )(form('a'));
  // Seller details, a product's pick, the Seller terms: refused, not run.
  for (const action of ['sell', 'connectPayouts'] as const)
    assert.deepEqual(await save(true, action), {
      ok: false,
      message: GUEST_WORDS.selling,
    });
  assert.equal(ran, 0);
  // A guest still edits their page, and an owner with an email still sells.
  assert.equal((await save(true, 'edit')).ok, true);
  assert.equal((await save(false, 'sell')).ok, true);
  assert.equal(ran, 2);
});

test('Buy and Publish send a guest to the email step, and nothing runs (#1276)', async () => {
  const press = (guest: boolean, may = true) =>
    guardWith(async () => ({ guest, may: () => may }), {
      needsEmail: emailFirst,
    })(
      'publish',
      {
        workspace: fromFirst,
        refused: (error) => error,
        emailFirst: (words, workspaceId: string) => `${workspaceId}: ${words}`,
      },
      async (access, workspaceId: string): Promise<string> =>
        `published ${access.guest} ${workspaceId}`
    )('a');
  assert.equal(await press(true), `a: ${GUEST_WORDS.publish}`);
  assert.equal(await press(false), 'published false a');
  // Someone whose role can't publish is never asked for an email.
  assert.equal(await press(true, false), WHO_CAN.publish);
});

test('an action that only reads can let a guest through (#1275)', async () => {
  const read = guardWith(
    async (workspaceId: string) => ({
      workspaceId,
      guest: true,
      may: () => true,
    }),
    { needsEmail: emailFirst }
  )(
    'sell',
    { workspace: fromFirst, refused: (error) => error, guest: 'may' },
    async (access, workspaceId: string): Promise<string> =>
      access.workspaceId === workspaceId ? 'read' : 'wrong page'
  );
  assert.equal(await read('a'), 'read');
});

test('someone whose role can’t sell hears that, not about an email (#1275)', async () => {
  const save = guardWith(async () => ({ guest: true, may: () => false }), {
    needsEmail: emailFirst,
  })(
    'sell',
    { workspace: fromFirst, refused: (error) => error },
    async (access, workspaceId: string): Promise<string> =>
      `saved ${access.guest} ${workspaceId}`
  );
  assert.equal(await save('a'), WHO_CAN.sell);
});
