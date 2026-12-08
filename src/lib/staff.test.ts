import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isStaff, staffDomains, staffIds } from './staff.ts';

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
