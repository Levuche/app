// Finds the learners' database (docs/COURSES.md) by its name and fills its
// id into this checkout's wrangler files, for the app and the sites Worker.
// The id isn't in the repository: the database is made by the first deploy
// that has this script.
//
//   node scripts/learning-database.mjs <production|dev>         deploy.yml
//   node scripts/learning-database.mjs <production|dev> --find  others
//
// A deploy makes the database when it isn't there. With --find nothing is
// made: when there is none, or Cloudflare doesn't say, the binding is taken
// out of the files, so a preview still goes up and says "try again" where a
// course would be (learningDb in src/lib/courses/learning-db.ts). It exits
// 1 only when Cloudflare didn't say.
//
// Needs CLOUDFLARE_API_TOKEN with D1 Edit (with --find, D1 Read is enough)
// and CLOUDFLARE_ACCOUNT_ID. Never run it for a commit: git would show the
// id as a change.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StepFailed, wrangler } from './quiet-wrangler.mjs';

/** Each target's database. */
export const LEARNING_DATABASES = {
  production: 'levuche-learning',
  dev: 'levuche-learning-dev',
};

const FILES = ['wrangler.jsonc', 'sites/wrangler.jsonc'];
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The binding's own braces in a wrangler file: nothing nests in them. */
const entryOf = (name) =>
  new RegExp(`\\{[^{}]*"database_name":\\s*"${name}"[^{}]*\\}`, 'g');

function entry(text, name) {
  const found = [...text.matchAll(entryOf(name))];
  if (found.length !== 1)
    throw new Error(`${found.length} bindings for ${name}, not one`);
  return { at: found[0].index, whole: found[0][0] };
}

/** The file with the database's id filled in; the same when run again. */
export function withDatabaseId(text, name, id) {
  if (!ID.test(id)) throw new Error('That is no database id');
  const { at, whole } = entry(text, name);
  const had = /("database_id":\s*)"[^"]*"/;
  const filled = had.test(whole)
    ? whole.replace(had, `$1"${id}"`)
    : whole.replace(
        `"database_name": "${name}"`,
        `"database_name": "${name}", "database_id": "${id}"`
      );
  return text.slice(0, at) + filled + text.slice(at + whole.length);
}

/** The file without the binding. */
export function withoutDatabase(text, name) {
  const { at, whole } = entry(text, name);
  const after = text.slice(at + whole.length).replace(/^,/, '');
  return text.slice(0, at) + after;
}

/** The database's id in what `wrangler d1 list --json` printed, or null. */
export function idIn(listed, name) {
  // Wrangler may say something of its own before the list.
  const from = listed.search(/^\[/m);
  if (from < 0) throw new StepFailed("couldn't read the list of databases");
  const all = JSON.parse(listed.slice(from));
  const one = all.find((database) => database.name === name);
  if (one && !ID.test(one.uuid))
    throw new StepFailed("couldn't read the list of databases");
  return one?.uuid ?? null;
}

const lookUp = (name) =>
  idIn(wrangler('list the databases', ['d1', 'list', '--json']), name);

function change(root, how) {
  // Both read before either is written: one file filled and one not would
  // give the two Workers different databases.
  const changed = FILES.map((file) => {
    const path = resolve(root, file);
    return [path, how(readFileSync(path, 'utf8'))];
  });
  for (const [path, text] of changed) writeFileSync(path, text);
}

function run(target, find, root) {
  const name = LEARNING_DATABASES[target];
  const takeOut = () => change(root, (text) => withoutDatabase(text, name));
  let id;
  try {
    id = lookUp(name);
  } catch (error) {
    if (find) takeOut();
    throw error;
  }
  if (!id && find) {
    takeOut();
    return `${name} isn't there yet, so its binding was left out`;
  }
  let made = false;
  if (!id) {
    // Beside the app's own database and the app itself (wrangler.jsonc,
    // "placement").
    wrangler(`make ${name}`, [
      'd1',
      'create',
      name,
      '--location',
      'enam',
      '--update-config=false',
    ]);
    made = true;
    id = lookUp(name);
    if (!id) throw new StepFailed(`made ${name}, but the list hasn't it`);
  }
  change(root, (text) => withDatabaseId(text, name, id));
  return `${name} ${made ? 'made' : 'found'}`;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [target, flag] = process.argv.slice(2);
  if (
    !Object.hasOwn(LEARNING_DATABASES, target) ||
    (flag !== undefined && flag !== '--find')
  ) {
    console.error('Say which database: production or dev, then maybe --find.');
    process.exit(2);
  }
  try {
    console.log(run(target, flag === '--find', process.cwd()));
  } catch (error) {
    const why = error instanceof StepFailed ? error.message : 'it broke';
    console.log(`::error::${LEARNING_DATABASES[target]}: ${why}`);
    if (!(error instanceof StepFailed)) console.error(error);
    process.exitCode = 1;
  }
}
