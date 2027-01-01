// The learners' database is found or made by its name, and its id filled
// into the wrangler files of that checkout (scripts/learning-database.mjs),
// with a stand-in for Wrangler first in the PATH. Run with `npm test`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { unstable_readConfig } from 'wrangler';
import {
  idIn,
  LEARNING_DATABASES,
  withDatabaseId,
  withoutDatabase,
} from '../../scripts/learning-database.mjs';
import { LEARNING_NEEDED_TABLES } from '../lib/backup-check.ts';
import { LEARNING_TABLES } from '../lib/courses/learning-db.ts';

const FILES = ['wrangler.jsonc', 'sites/wrangler.jsonc'];
// Made up.
const ID = '01234567-89ab-4cde-8f01-23456789abcd';
const OTHER = '11111111-2222-4333-8444-555555555555';

const dir = mkdtempSync(join(tmpdir(), 'levuche-learning-db-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const bin = join(dir, 'bin');
mkdirSync(bin);
/** Wrangler's place: $THERE is the file with the account's databases. */
writeFileSync(
  join(bin, 'npx'),
  `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(3);
const all = JSON.parse(fs.readFileSync(process.env.THERE, 'utf8'));
fs.appendFileSync(process.env.THERE + '.asked', args.join(' ') + '\\n');
if (process.env.FAIL === args[1]) {
  console.error('the account 4711 may not [code: 10000]');
  process.exit(1);
}
if (args[1] === 'create') {
  all.push({ name: args[2], uuid: '${ID}' });
  fs.writeFileSync(process.env.THERE, JSON.stringify(all));
} else console.log('A word first.\\n' + JSON.stringify(all, null, 2));
`,
  { mode: 0o755 }
);

/** A checkout of its own, with these databases in the account. */
function checkout(name: string, there: Record<string, string> = {}) {
  const root = join(dir, name);
  mkdirSync(join(root, 'sites'), { recursive: true });
  for (const file of FILES) copyFileSync(file, join(root, file));
  const account = join(root, 'account.json');
  writeFileSync(
    account,
    JSON.stringify(
      Object.entries(there).map(([n, uuid]) => ({ name: n, uuid }))
    )
  );
  return {
    run(args: string[], env: Record<string, string> = {}) {
      const ran = spawnSync(
        process.execPath,
        [resolve('scripts/learning-database.mjs'), ...args],
        {
          cwd: root,
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${bin}${delimiter}${process.env.PATH}`,
            THERE: account,
            ...env,
          },
        }
      );
      return { status: ran.status, log: ran.stdout + ran.stderr };
    },
    asked: () =>
      existsSync(`${account}.asked`)
        ? readFileSync(`${account}.asked`, 'utf8').trim().split('\n')
        : [],
    text: () => FILES.map((file) => readFileSync(join(root, file), 'utf8')),
    /** Both Workers' LEARNING_DB, as Wrangler itself reads them. */
    bindings: (env?: string) =>
      FILES.map(
        (file) =>
          unstable_readConfig({
            config: join(root, file),
            env,
          }).d1_databases.find((one) => one.binding === 'LEARNING_DB')
            ?.database_id
      ),
  };
}

test('both Workers name the same database, and no id is in the repository', () => {
  for (const file of FILES)
    for (const [env, name] of [
      [undefined, LEARNING_DATABASES.production],
      ['dev', LEARNING_DATABASES.dev],
    ] as const) {
      const [one, ...more] = unstable_readConfig({
        config: file,
        env,
      }).d1_databases.filter((db) => db.binding === 'LEARNING_DB');
      assert.deepEqual(
        [one.database_name, one.database_id, more.length],
        [name, undefined, 0]
      );
    }
});

test('a deploy finds the database and fills its id into both files', () => {
  const { run, asked, bindings, text } = checkout('found', {
    'levuche-learning': ID,
    'levuche-learning-dev': OTHER,
  });
  assert.deepEqual(run(['production']), {
    status: 0,
    log: 'levuche-learning found\n',
  });
  assert.deepEqual(bindings(), [ID, ID]);
  assert.deepEqual(
    bindings('dev'),
    [undefined, undefined],
    'the other target stays'
  );
  const once = text();
  assert.equal(run(['production']).status, 0);
  assert.deepEqual(text(), once, 'the same when run again');
  assert.equal(run(['dev']).status, 0);
  assert.deepEqual([...bindings(), ...bindings('dev')], [ID, ID, OTHER, OTHER]);
  assert.ok(asked().every((one) => one === 'd1 list --json'));
});

test('the first deploy makes it, and only a deploy', () => {
  const first = checkout('first', { 'levuche-app': OTHER });
  const looked = first.run(['production', '--find']);
  assert.equal(looked.status, 0, looked.log);
  assert.match(looked.log, /isn't there yet/);
  assert.deepEqual(first.bindings(), [undefined, undefined]);
  assert.ok(first.text().every((text) => !text.includes('"levuche-learning"')));
  assert.ok(!first.asked().some((one) => one.includes('create')));

  const deploy = checkout('deploy', { 'levuche-app': OTHER });
  assert.deepEqual(deploy.run(['production']), {
    status: 0,
    log: 'levuche-learning made\n',
  });
  assert.deepEqual(deploy.bindings(), [ID, ID]);
  assert.equal(
    deploy.asked().find((one) => one.includes('create')),
    'd1 create levuche-learning --location enam --update-config=false'
  );
});

test('when Cloudflare doesn’t say, a deploy stops and nothing is made', () => {
  const deploy = checkout('refused');
  const was = deploy.text();
  const refused = deploy.run(['production'], { FAIL: 'list' });
  assert.deepEqual(refused, {
    status: 1,
    log: "::error::levuche-learning: couldn't list the databases (Cloudflare code 10000)\n",
  });
  assert.deepEqual(deploy.text(), was);
  assert.equal(deploy.asked().length, 1);
  // May list, may not make.
  assert.match(
    deploy.run(['production'], { FAIL: 'create' }).log,
    /couldn't make levuche-learning \(Cloudflare code 10000\)/
  );
  assert.deepEqual(deploy.text(), was);
  // A preview goes up without the binding, and its job still hears of it.
  const preview = checkout('preview');
  assert.equal(preview.run(['dev', '--find'], { FAIL: 'list' }).status, 1);
  assert.deepEqual(preview.bindings('dev'), [undefined, undefined]);
  assert.equal(checkout('unsaid').run([]).status, 2);
  assert.equal(checkout('typo').run(['dev', '--make']).status, 2);
});

test('an answer or a file that isn’t as expected is an error, never a guess', () => {
  assert.equal(idIn('Hello\n[]', 'x'), null);
  assert.throws(() => idIn('Hello', 'x'), /couldn't read/);
  assert.throws(
    () => idIn('[{"name":"x","uuid":"no id"}]', 'x'),
    /couldn't read/
  );
  assert.throws(() => withDatabaseId('{}', 'x', ID), /0 bindings for x/);
  assert.throws(
    () => withDatabaseId('{ "database_name": "x" }', 'x', 'nope'),
    /no database id/
  );
  assert.throws(
    () =>
      withoutDatabase('{ "database_name": "x" } { "database_name": "x" }', 'x'),
    /2 bindings/
  );
});

test('the learners’ tables are all known, and made by its migrations', () => {
  const made = readdirSync('migrations-learning')
    .map((name) => readFileSync(join('migrations-learning', name), 'utf8'))
    .join('\n');
  const tables = [...made.matchAll(/^CREATE TABLE (\w+)/gm)].map(
    (one) => one[1]
  );
  assert.deepEqual([...tables].sort(), [...LEARNING_TABLES].sort());
  for (const table of LEARNING_NEEDED_TABLES) assert.ok(tables.includes(table));
});
