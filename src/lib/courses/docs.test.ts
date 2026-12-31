// docs/COURSES.md names everything the other parts of courses may call: each
// exported function, and each one the stores answer with. Run with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const dir = import.meta.dirname;
const doc = readFileSync(join(dir, '../../../docs/COURSES.md'), 'utf8');

/** For the stores themselves, or one line for a whole family there. */
const NOT_SAID =
  /^(to[A-Z]\w+|(check|read)[A-Z]\w+|LearningDown|doneItems|between|inField|onlyIf|refused|stoppedAs\w+)$/;

test('docs/COURSES.md names every function of the course stores and rules', async () => {
  const names = new Set<string>();
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue;
    const all = (await import(join(dir, file))) as Record<string, unknown>;
    for (const [name, value] of Object.entries(all)) {
      if (typeof value !== 'function') continue;
      names.add(name);
      // Made with nothing to ask: only their names are looked at.
      if (/(Store|Jobs|Reader)$/.test(name))
        for (const one of Object.keys(value({}, {}))) names.add(one);
    }
  }
  assert.ok(names.has('publish') && names.has('writeGrant'));
  assert.deepEqual(
    [...names].filter(
      (name) => !NOT_SAID.test(name) && !doc.includes(`\`${name}\``)
    ),
    []
  );
});
