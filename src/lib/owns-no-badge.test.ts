// Hiding the badge (#8) is read with strictAbsent and fails closed. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IWorkspace } from '@buildbase/sdk';
import { ownsNoBadge } from './owns-no-badge.ts';

const owns = (over?: object) =>
  ownsNoBadge(over as IWorkspace['entitlement'] | undefined);

test('only an explicit yes hides the badge, and no answer is null', () => {
  const answer = (features: object) =>
    owns({ planSlug: null, standing: 'none', features });
  assert.equal(answer({ site: true, 'no-badge': true }), true);
  assert.equal(answer({ site: true, 'no-badge': false }), false);
  // A feature the answer doesn't name isn't held.
  assert.equal(answer({ site: true }), false);
  // No answer Buildbase composed (no standing, no plan), or none at all.
  assert.equal(owns({ features: { 'no-badge': true } }), null);
  assert.equal(owns(undefined), null);
});
