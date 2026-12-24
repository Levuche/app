// A local D1 with every migration already applied, for the database tests
// (docs/DATABASE.md). Applying all of migrations/ takes most of a minute,
// and each D1 test file used to do it again in its own temp dir, so
// `npm test` spent nine minutes or more on it in CI. Now the migrations are
// applied once into a template, kept under the system temp dir and named by
// a hash of migrations/, wrangler.jsonc and the Wrangler version, and each
// test file copies that template into its own dir. A changed migration
// makes a new template, so a test never runs on an old schema.
//
// `npm test` makes the template first (`node src/test/d1.ts`), so the test
// files running side by side don't all make it at once. A test file run
// alone makes it itself when it's missing.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const READY = '.ready';

/** Everything that changes what `migrations apply` leaves behind. */
function templateKey(): string {
  const hash = createHash('sha256');
  const dir = join(root, 'migrations');
  for (const name of readdirSync(dir).sort()) {
    hash
      .update(name)
      .update('\0')
      .update(readFileSync(join(dir, name)));
  }
  hash.update(readFileSync(join(root, 'wrangler.jsonc')));
  const wrangler = JSON.parse(
    readFileSync(join(root, 'node_modules/wrangler/package.json'), 'utf8')
  ) as { version: string };
  hash.update(wrangler.version);
  return hash.digest('hex').slice(0, 16);
}

/** The migrated template's dir, made the first time it's asked for. */
export function d1Template(): string {
  const dir = join(tmpdir(), `levuche-d1-template-${templateKey()}`);
  if (existsSync(join(dir, READY))) return dir;
  const staging = mkdtempSync(join(tmpdir(), 'levuche-d1-staging-'));
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      staging,
    ],
    {
      cwd: root,
      env: { ...process.env, CI: '1' },
      stdio: 'pipe',
      // Wrangler prints the whole list again after every migration, over
      // 1 MiB from the 74th on, where Node's own limit ends the command.
      maxBuffer: 64 * 1024 * 1024,
    }
  );
  writeFileSync(join(staging, READY), '');
  try {
    // Whole or not at all: another process may have made it meanwhile.
    renameSync(staging, dir);
  } catch {
    rmSync(staging, { recursive: true, force: true });
    if (!existsSync(join(dir, READY)))
      throw new Error(`No D1 template in ${dir}`);
  }
  return dir;
}

/**
 * Puts a freshly migrated local D1 in `dir`, as
 * `wrangler d1 migrations apply DB --local --persist-to <dir>` would, so
 * `getPlatformProxy({ persist: { path: join(dir, 'v3') } })` opens it.
 */
export function migratedD1(dir: string): void {
  cpSync(d1Template(), dir, {
    recursive: true,
    filter: (src) => basename(src) !== READY,
  });
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  console.log(`D1 template: ${d1Template()}`);
}
