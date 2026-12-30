// The one list of who may do what (permissions.ts, #433): each built-in
// role against each action, a role Levuche doesn't know, and docs/ROLES.md's
// matrix against the list and what Buildbase grants each role (#432), so a
// change to one without the other fails. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  ACTIONS,
  type Action,
  allowed,
  holds,
  MEMBER,
  type Membership,
  meets,
  NOT_OWNER,
  OWNER,
  ownerMembership,
  ROLE_GRANTS,
  aRole,
  roleName,
  rolesToGive,
  WHO_CAN,
} from './permissions.ts';

/** The four people of the matrix, as Buildbase answers permissions/me. */
const PEOPLE: Record<string, Membership> = {
  owner: { role: 'admin', isOwner: true, permissions: ROLE_GRANTS.admin },
  admin: { role: 'admin', isOwner: false, permissions: ROLE_GRANTS.admin },
  editor: { role: 'editor', isOwner: false, permissions: ROLE_GRANTS.editor },
  viewer: { role: 'viewer', isOwner: false, permissions: ROLE_GRANTS.viewer },
};

/** Who may take each action, from #431's matrix. */
const EXPECTED: Record<Action, string[]> = {
  view: ['owner', 'admin', 'editor', 'viewer'],
  edit: ['owner', 'admin', 'editor'],
  publish: ['owner', 'admin', 'editor'],
  rename: ['owner', 'admin'],
  manage: ['owner', 'admin'],
  ownDomain: ['owner', 'admin'],
  verifySearch: ['owner', 'admin'],
  pageTools: ['owner', 'admin'],
  delete: ['owner'],
  seeBought: ['owner', 'admin', 'editor', 'viewer'],
  buy: ['owner', 'admin'],
  cancelPurchase: ['owner', 'admin'],
  receipts: ['owner', 'admin'],
  connectPayouts: ['owner'],
  sell: ['owner', 'admin'],
  seeSales: ['owner', 'admin'],
  seeAudience: ['owner', 'admin'],
  manageAudience: ['owner', 'admin'],
  sendEvents: ['owner', 'admin'],
  connectEmailTools: ['owner', 'admin'],
  seeTeam: ['owner', 'admin', 'editor', 'viewer'],
  seeInvitations: ['owner', 'admin'],
  invite: ['owner', 'admin'],
  changeRole: ['owner', 'admin'],
  removeMember: ['owner', 'admin'],
  leave: ['admin', 'editor', 'viewer'],
};

test('each role may take exactly the actions of the matrix', () => {
  assert.deepEqual(
    Object.keys(EXPECTED).sort(),
    Object.keys(ACTIONS).sort(),
    'every action has a row'
  );
  for (const [action, who] of Object.entries(EXPECTED))
    for (const [person, me] of Object.entries(PEOPLE))
      assert.equal(
        allowed(me, action as Action),
        who.includes(person),
        `${person} ${who.includes(person) ? 'may' : 'may not'} ${action}`
      );
});

test('admins hold every permission, even one Buildbase left off the list', () => {
  assert.equal(holds({ role: 'admin', permissions: [] }, 'app:site:new'), true);
  assert.equal(
    holds({ role: 'editor', permissions: [] }, 'app:site:edit'),
    false
  );
});

test('someone not on the team may do nothing, the team-wide actions included', () => {
  for (const me of [
    {},
    {
      role: '',
      isOwner: true,
      permissions: ['app:site:edit', 'app:site:publish'],
    },
  ])
    for (const action of Object.keys(ACTIONS) as Action[])
      assert.equal(allowed(me, action), false, action);
});

test('a role made in the console gets exactly its permissions and keeps its name', () => {
  const helper: Membership = {
    role: 'shop-helper',
    isOwner: false,
    permissions: ['app:audience:view', 'workspace:members:view'],
  };
  assert.equal(allowed(helper, 'seeAudience'), true);
  assert.equal(allowed(helper, 'manageAudience'), false);
  assert.equal(allowed(helper, 'edit'), false);
  assert.equal(allowed(helper, 'view'), true);
  assert.equal(roleName('shop-helper'), 'shop-helper');
  assert.equal(roleName('editor'), 'Editor');
  assert.equal(roleName('admin', true), 'Owner');
});

test('sales and money are for the owner and admins, however they are asked for', () => {
  const everything = [...new Set(Object.values(ACTIONS))] as string[];
  const who: [string, Membership, boolean][] = [
    ['the owner', { ...PEOPLE.owner, permissions: everything }, true],
    [
      'an owner by isOwner alone',
      { role: 'editor', isOwner: true, permissions: everything },
      true,
    ],
    ['an admin', { ...PEOPLE.admin, permissions: everything }, true],
    ['an editor', { ...PEOPLE.editor, permissions: everything }, false],
    ['a viewer', { ...PEOPLE.viewer, permissions: everything }, false],
    [
      'a role made in the console',
      { role: 'team-lead', permissions: everything },
      false,
    ],
  ];
  for (const [person, me, may] of who)
    for (const action of ['seeSales', 'sell'] as const) {
      // A screen's `allows`, a server action's and an agent's `may`, `can`.
      assert.equal(allowed(me, action), may, `${person}: ${action}`);
      assert.equal(meets(me, ACTIONS[action]), may, `${person}: ${action}`);
      assert.equal(holds(me, ACTIONS[action]), may, `${person}: ${action}`);
    }
});

test('every other permission is what Buildbase answered, for every role', () => {
  const permissions = [
    ...new Set(Object.values(ACTIONS).filter((need) => need.includes(':'))),
  ].filter((need) => !need.startsWith('workspace:selling:'));
  assert.ok(permissions.length >= 12);
  for (const role of ['editor', 'viewer', 'team-lead'])
    for (const need of permissions) {
      assert.equal(holds({ role, permissions: [need] }, need), true, need);
      assert.equal(holds({ role, permissions: [] }, need), false, need);
    }
});

test('a role reads in a sentence with its article, the owner as the owner', () => {
  assert.equal(aRole('admin'), 'an admin');
  assert.equal(aRole('editor'), 'an editor');
  assert.equal(aRole('viewer'), 'a viewer');
  assert.equal(aRole('admin', true), 'the owner');
  assert.equal(aRole('shop-helper'), 'a shop-helper');
});

test('only the owner and admins may make someone an admin (#434, #439)', () => {
  const asked = (me: Membership) =>
    rolesToGive({
      isOwner: me.isOwner === true,
      can: (permission) => holds(me, permission),
    });
  assert.deepEqual(asked(PEOPLE.owner), ['admin', 'editor', 'viewer']);
  assert.deepEqual(asked(PEOPLE.admin), ['admin', 'editor', 'viewer']);
  // A role made in the console that changes the team but doesn't hold
  // everything gives editor and viewer, never more than it has.
  const lead: Membership = {
    role: 'team-lead',
    permissions: [
      'workspace:members:invite',
      'workspace:members:role-change',
      'app:site:edit',
    ],
  };
  assert.deepEqual(asked(lead), ['editor', 'viewer']);
  // An owner whose own role isn't admin still gives it.
  assert.deepEqual(asked({ ...lead, isOwner: true }), [
    'admin',
    'editor',
    'viewer',
  ]);
});

test('every action has a line saying who can', () => {
  for (const action of Object.keys(ACTIONS) as Action[])
    assert.ok(WHO_CAN[action].length > 0, action);
});

/** docs/ROLES.md's matrix: each row's ticks and its "Checked by" cell. */
function matrix() {
  const doc = readFileSync(
    new URL('../../docs/ROLES.md', import.meta.url),
    'utf8'
  );
  const part = doc.slice(
    doc.indexOf('## The matrix'),
    doc.indexOf('## How the code checks')
  );
  return part
    .split('\n')
    .filter((line) =>
      /^\|\s*(Page|Money|Selling|Audience|Team|Agents)\s*\|/.test(line)
    )
    .map((line) => {
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim());
      const [, action, owner, admin, editor, viewer, checkedBy] = cells;
      return { action, ticks: { owner, admin, editor, viewer }, checkedBy };
    });
}

/** The needs a "Checked by" cell names, or none for the agents' row and public ones. */
function needsOf(checkedBy: string): string[] {
  if (checkedBy === 'membership') return [MEMBER];
  if (checkedBy === 'membership, not the owner') return [NOT_OWNER];
  if (checkedBy.startsWith('owner')) return [OWNER];
  if (checkedBy.includes("person's")) return [];
  // Public to everyone, like an uploaded font: no role is checked.
  if (checkedBy.startsWith('none')) return [];
  const permission = /`([^`]+)`/.exec(checkedBy)?.[1];
  assert.ok(permission, `a need in "${checkedBy}"`);
  // `workspace:members:*` is inviting, removing and changing roles.
  return permission.endsWith(':*')
    ? ['invite', 'remove', 'role-change'].map((end) =>
        permission.replace('*', end)
      )
    : [permission];
}

test('docs/ROLES.md matches the list and what Buildbase grants each role', () => {
  const rows = matrix();
  assert.ok(rows.length >= 18, 'the matrix was read');
  const needs = new Set<string>(Object.values(ACTIONS));
  for (const row of rows)
    for (const need of needsOf(row.checkedBy)) {
      assert.ok(needs.has(need), `"${row.action}": ${need} is in ACTIONS`);
      for (const [person, me] of Object.entries(PEOPLE))
        assert.equal(
          meets(me, need),
          row.ticks[person as keyof typeof row.ticks] === '✓',
          `"${row.action}" for ${person}`
        );
    }
  for (const need of needs)
    assert.ok(
      rows.some((row) => needsOf(row.checkedBy).includes(need)),
      `${need} has a row in docs/ROLES.md`
    );
});

test('who made a page is its owner, and nobody else is told without asking', () => {
  // Buildbase names the maker by id, or as the person.
  for (const createdBy of ['u1', { _id: 'u1' }, { id: 'u1', _id: 'row' }]) {
    const me = ownerMembership('u1', createdBy);
    assert.ok(me);
    for (const action of Object.keys(ACTIONS) as Action[])
      assert.equal(allowed(me, action), allowed(PEOPLE.owner, action), action);
  }
  // Someone else's page, or no maker named: Buildbase is asked.
  for (const createdBy of ['u2', { _id: 'u2' }, {}, '', null, undefined])
    assert.equal(ownerMembership('u1', createdBy), null);
  assert.equal(ownerMembership('', ''), null);
});
