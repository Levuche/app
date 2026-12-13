// The log line for a refused workspace: status, Buildbase's code and the
// limit's name, and nothing else. Run with `npm test`. Made-up data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { logWorkspaceRefusal } from './workspace-refusal.ts';

function logged(error: unknown) {
  const lines: string[] = [];
  const original = console.error;
  console.error = (line: string) => lines.push(line);
  try {
    logWorkspaceRefusal('new', error);
  } finally {
    console.error = original;
  }
  return JSON.parse(lines[0]);
}

test('a plan ceiling logs its status, code and limit', () => {
  const error = Object.assign(new Error('Plan limit reached'), {
    status: 402,
    code: 'PLAN_LIMIT_REACHED',
    limit: 'workspaces',
  });
  assert.deepEqual(logged(error), {
    message: 'Buildbase refused to make a workspace',
    where: 'new',
    status: 402,
    code: 'PLAN_LIMIT_REACHED',
    limit: 'workspaces',
  });
});

test('nothing but plain codes is logged', () => {
  const line = logged({
    status: 403,
    code: 'made up <b>html</b> and spaces',
    email: 'someone@example.com',
    message: 'Sam Example has too many pages',
  });
  assert.deepEqual(line, {
    message: 'Buildbase refused to make a workspace',
    where: 'new',
    status: 403,
  });
});
