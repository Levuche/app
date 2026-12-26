// Wrangler for the workflows whose log anyone can read (backup.yml): this
// repository is public, and Wrangler's own words can hold names and sizes.
// Nothing it says is printed. A step that fails is named in our words, with
// Cloudflare's error code when there is one.
import { execFileSync } from 'node:child_process';

/** An error whose message may stand in a public log. */
export class StepFailed extends Error {
  constructor(message, said = '') {
    super(message);
    this.said = said;
  }
}

/** Runs Wrangler and returns what it printed. `step` says what it was for. */
export function wrangler(step, args) {
  try {
    return execFileSync('npx', ['wrangler', ...args], {
      env: { ...process.env, CI: '1' },
      stdio: 'pipe',
      maxBuffer: 64 * 1024 * 1024,
    }).toString();
  } catch (error) {
    const said = `${error.stdout ?? ''}${error.stderr ?? ''}`;
    const code = /\[code: (\d+)\]/.exec(said)?.[1];
    throw new StepFailed(
      `couldn't ${step}${code ? ` (Cloudflare code ${code})` : ''}`,
      said
    );
  }
}

/**
 * Runs `work` and prints its last word: one line, whatever happened. An
 * error that isn't ours may quote what it was reading, so it stays unsaid.
 */
export async function quietly(name, work) {
  try {
    console.log(`${name}: ${await work()}`);
  } catch (error) {
    const why = error instanceof StepFailed ? error.message : 'it broke';
    console.log(`::error::${name}: ${why}`);
    process.exitCode = 1;
  }
}
