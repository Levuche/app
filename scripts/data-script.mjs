// What every script of the workflow "Run a data script" shares
// (.github/workflows/data-script.yml, docs/DATABASE.md, Scripts on a
// database): which database, a dry run unless told otherwise, a log that
// says only done or failed, and the report in the private bucket.
import { quietly, StepFailed, wrangler } from './quiet-wrangler.mjs';
import { putPrivate } from './r2-items.mjs';

const DATABASES = { production: 'levuche-app', dev: 'levuche-app-dev' };

/** Reads the target and the options a script was started with. */
export function readWords([target, ...words], extra = []) {
  if (!Object.hasOwn(DATABASES, target ?? ''))
    throw new StepFailed('say which database: production or dev');
  const known = ['--dry-run', '--write', ...extra];
  for (const word of words)
    if (!known.includes(word.split('=')[0]))
      throw new StepFailed("that's not an option of this script");
  if (words.includes('--write') && words.includes('--dry-run'))
    throw new StepFailed('choose --dry-run or --write, not both');
  return {
    target,
    database: DATABASES[target],
    // Nothing is written to a database without this word.
    write: words.includes('--write'),
    words,
  };
}

/**
 * Runs a script: `work` gets the words above and `query`, and returns its
 * report. Counts, ids and lists go only in there, never in the log.
 */
export const dataScript = (name, work, { options = [] } = {}) =>
  quietly(name, async () => {
    const started = readWords(process.argv.slice(2), options);
    const bucket = process.env.REPORT_BUCKET?.trim();
    // Before any work: a run that leaves no report isn't written down.
    if (!bucket)
      throw new StepFailed('there is no private bucket for the report');
    const query = (step, sql) =>
      JSON.parse(
        wrangler(step, [
          'd1',
          'execute',
          started.database,
          '--remote',
          '--json',
          `--command=${sql}`,
        ])
      )[0].results;
    const report = await work({ ...started, query });
    const at = new Date().toISOString();
    const key = `scripts/${started.target}/${at.replace(/[:.]/g, '-')}-${name}.json`;
    const { target, write } = started;
    await putPrivate(
      'save the report',
      bucket,
      key,
      JSON.stringify({ script: name, target, write, at, ...report }, null, 2),
      'application/json'
    );
    return `done, the report is ${key} in the private bucket`;
  });
