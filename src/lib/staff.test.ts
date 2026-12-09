import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isStaff, isStaffAdmin, staffDomains, staffIds } from './staff.ts';

test('staff are the user ids listed, and nobody when none are', () => {
  assert.equal(staffIds(undefined).size, 0);
  assert.equal(staffIds('').size, 0);
  assert.deepEqual([...staffIds(' a1 , b2,,')], ['a1', 'b2']);
  assert.equal(isStaff({ id: 'a1' }, { ids: 'a1,b2' }), true);
  assert.equal(isStaff({ id: 'a' }, { ids: 'a1,b2' }), false);
  assert.equal(isStaff({ id: '' }, { ids: '' }), false);
});

test('a verified email at a listed domain is staff, nothing else is', () => {
  const domains = 'levuche.com, @Buildbase.app';
  assert.deepEqual(
    [...staffDomains(domains)],
    ['levuche.com', 'buildbase.app']
  );
  const person = (email: string, more = {}) =>
    isStaff({ id: 'u1', email, emailVerified: true, ...more }, { domains });
  assert.equal(person('sam@levuche.com'), true);
  assert.equal(person(' Sam@BUILDBASE.app '), true);
  assert.equal(person('sam@levuche.com', { emailVerified: false }), false);
  assert.equal(person('sam@levuche.com', { emailVerified: undefined }), false);
  assert.equal(person('sam@levuche.com', { isAnonymous: true }), false);
  assert.equal(
    person('sam@levuche.com', { impersonation: { actorName: 'x' } }),
    false
  );
  assert.equal(person('sam@levuche.com.evil.io'), false);
  assert.equal(person('sam@sub.levuche.com'), false);
  assert.equal(person('levuche.com@gmail.com'), false);
  assert.equal(person('sam@gmail.com'), false);
  // No domains set: only the ids list.
  assert.equal(
    isStaff({ id: 'u1', email: 'sam@levuche.com', emailVerified: true }, {}),
    false
  );
});

test('a showcase publisher is on the team and in the publishers list', async () => {
  const { isShowcasePublisher } = await import('./staff.ts');
  const team = { ids: 'staff1,staff2', domains: 'levuche.com' };
  const at = (email: string, emailVerified = true) => ({
    id: `u-${email}`,
    email,
    emailVerified,
  });
  const ok = (user: Parameters<typeof isShowcasePublisher>[0], list: string) =>
    isShowcasePublisher(user, { ...team, publishers: list });

  // By user id.
  assert.equal(ok({ id: 'staff1' }, 'staff1'), true);
  assert.equal(ok({ id: 'staff2' }, 'staff1'), false);
  // By email, any case.
  assert.equal(ok(at('Sam@Levuche.com'), 'sam@levuche.com'), true);
  assert.equal(ok(at('ana@levuche.com'), 'sam@levuche.com'), false);
  // Every address at a domain, written either way.
  assert.equal(ok(at('ana@levuche.com'), '*@levuche.com'), true);
  assert.equal(ok(at('ana@levuche.com'), '@levuche.com'), true);
  assert.equal(ok(at('ana@sub.levuche.com'), '*@levuche.com'), false);
  assert.equal(ok(at('ana@levuche.com.evil.io'), '*@levuche.com'), false);
  // An unverified address never counts.
  assert.equal(ok(at('ana@levuche.com', false), '*@levuche.com'), false);
  // Listed, not on the team.
  assert.equal(ok({ id: 'other' }, 'other'), false);
  assert.equal(ok(at('x@gmail.com'), 'x@gmail.com'), false);
  // No list: everyone on the team, nobody else.
  assert.equal(ok({ id: 'staff1' }, ' '), true);
  assert.equal(ok(at('ana@levuche.com'), ''), true);
  assert.equal(ok(at('x@gmail.com'), ''), false);
  assert.equal(ok(at('ana@levuche.com', false), ''), false);
  // A console owner signed in as a publisher never is one.
  assert.equal(
    ok({ id: 'staff1', impersonation: { by: 'x' } }, 'staff1'),
    false
  );
});

test('an admin is a showcase publisher: the team, narrowed by SHOWCASE_PUBLISHERS when set', () => {
  const team = { ids: 'a1,s1', domains: 'team.example' };
  // Unset: everyone on the team.
  assert.equal(isStaffAdmin({ id: 's1' }, { ...team, publishers: '' }), true);
  assert.equal(isStaffAdmin({ id: 'x9' }, { ...team, publishers: '' }), false);
  // Set: only those listed, by id or verified email wildcard.
  const narrowed = { ...team, publishers: 'a1,*@team.example' };
  assert.equal(isStaffAdmin({ id: 'a1' }, narrowed), true);
  assert.equal(isStaffAdmin({ id: 's1' }, narrowed), false);
  assert.equal(
    isStaffAdmin(
      { id: 'u5', email: 'sam@team.example', emailVerified: true },
      narrowed
    ),
    true
  );
  // A console owner signed in as someone is never one.
  assert.equal(isStaffAdmin({ id: 'a1', impersonation: {} }, narrowed), false);
});
