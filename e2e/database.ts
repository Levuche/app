import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isLocked } from './patient-d1.mjs';

/** Tries at a statement while the app or the sites Worker is writing. */
const TRIES = 5;

/**
 * Runs SQL on the local D1 the app and the sites Worker share, and answers
 * the rows it gave. Every spec that reads or writes the database does it
 * here: the file takes one writer at a time and refuses a second one at
 * once (e2e/patient-d1.mjs), so a locked database is asked again. All of
 * the SQL runs or none does, so asking again never does it twice.
 */
export function d1<T = Record<string, unknown>>(sql: string): T[] {
  const dir = mkdtempSync(join(tmpdir(), 'e2e-d1-'));
  const file = join(dir, 'run.sql');
  writeFileSync(file, sql);
  try {
    for (let left = TRIES; ; left--) {
      try {
        const out = execFileSync(
          'npx',
          [
            ...['wrangler', 'd1', 'execute', 'DB', '--local', '--json'],
            ...['--file', file],
          ],
          { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
        ).toString();
        return (JSON.parse(out) as { results?: T[] }[]).flatMap(
          (one) => one.results ?? []
        );
      } catch (error) {
        // With --json, Wrangler says why on its output, not its errors.
        const said = String((error as { stdout?: Buffer }).stdout ?? '');
        if (left > 1 && isLocked(said)) continue;
        throw new Error(`${said || String(error)}\n${sql}`, { cause: error });
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
