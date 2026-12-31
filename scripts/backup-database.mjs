// The nightly database backup (#560, .github/workflows/backup.yml). Exports
// the D1 database with Wrangler, checks the export (backupProblems in
// src/lib/backup-check.ts), and puts it, gzipped, in a private R2 bucket
// that only the team's Cloudflare account reaches. The bucket's own
// lifecycle rule deletes old copies (docs/DATABASE.md, Backups).
//
//   node scripts/backup-database.mjs <production|dev>
//   node scripts/backup-database.mjs <learning-production|learning-dev>
//
// The second two are the learners' databases (docs/COURSES.md), each copied
// to a folder of its own. scripts/learning-database.mjs --find runs first:
// it fills in the id, or takes the binding out when there is no database
// yet, and then there is nothing to save. Once there was a copy, no
// database is an error.
//
// Needs CLOUDFLARE_API_TOKEN with D1 Edit (an export locks the database, so
// Cloudflare refuses a key with only D1 Read: code 10000, #1666),
// CLOUDFLARE_ACCOUNT_ID, the R2 key pair of scripts/r2-items.mjs and
// BACKUP_BUCKET (a repository variable); without a bucket it fails, since
// nothing was saved. The export holds creators' content: it's written
// only to this run's own temporary folder and the private bucket, never
// printed and never kept as a workflow artifact. The log is public, so it
// says saved or failed and no more: counts and what was wrong go in the
// bucket.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  backupProblems,
  LEARNING_NEEDED_TABLES,
  LEARNING_TRIMMED_TABLES,
  NEEDED_TABLES,
  summarizeExport,
} from '../src/lib/backup-check.ts';
import { quietly, StepFailed, wrangler } from './quiet-wrangler.mjs';
import { putPrivate, r2Items } from './r2-items.mjs';

// What each database must hold. A table a new migration makes is asked for
// on production only once that migration ran there.
const LEARNING = {
  needs: LEARNING_NEEDED_TABLES,
  // Nobody has a course yet on the day it's made.
  notEmpty: [],
  trimmed: LEARNING_TRIMMED_TABLES,
  madeByDeploy: true,
};
const TARGETS = {
  'learning-production': { database: 'levuche-learning', ...LEARNING },
  'learning-dev': { database: 'levuche-learning-dev', ...LEARNING },
  production: {
    database: 'levuche-app',
    needs: NEEDED_TABLES,
    notEmpty: ['sites'],
  },
  dev: {
    database: 'levuche-app-dev',
    needs: NEEDED_TABLES,
    notEmpty: ['sites'],
  },
};

const target = process.argv[2];
if (!Object.hasOwn(TARGETS, target)) {
  console.error(`Say which database: ${Object.keys(TARGETS).join(', ')}.`);
  process.exit(2);
}
const { database, madeByDeploy, ...rules } = TARGETS[target];
const bucket = process.env.BACKUP_BUCKET?.trim();
const latestKey = `${target}/latest.json`;

/** Last night's summary, to notice a table that suddenly lost its rows. */
async function lastNight() {
  try {
    const kept = await r2Items(bucket).get(latestKey);
    // The very first backup has nothing to compare with. Any other reason
    // is a check that wasn't made.
    return { summary: kept && (JSON.parse(await kept.text()).summary ?? null) };
  } catch {
    return { summary: null, problem: "Last night's summary couldn't be read." };
  }
}

await quietly(target, async () => {
  if (!bucket)
    throw new StepFailed(
      'nothing was backed up, since the BACKUP_BUCKET variable is empty (docs/DATABASE.md, Backups)'
    );
  if (
    madeByDeploy &&
    !readFileSync('wrangler.jsonc', 'utf8').includes(`"${database}"`)
  ) {
    const before = await lastNight();
    if (before.summary || before.problem)
      throw new StepFailed('the database is gone, and it was there before');
    return 'not made yet, so there is nothing to save';
  }
  const dir = mkdtempSync(join(tmpdir(), 'levuche-backup-'));
  const sqlFile = join(dir, `${database}.sql`);
  wrangler('export the database', [
    'd1',
    'export',
    database,
    '--remote',
    `--output=${sqlFile}`,
  ]);
  const sql = readFileSync(sqlFile, 'utf8');
  const summary = summarizeExport(sql);
  const previous = await lastNight();

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const key = `${target}/${stamp}.sql.gz`;
  await putPrivate(
    'save the copy',
    bucket,
    key,
    gzipSync(sql),
    'application/gzip'
  );

  const problems = backupProblems(summary, previous.summary, rules);
  if (previous.problem) problems.push(previous.problem);
  const putJson = (step, name, value) =>
    putPrivate(
      step,
      bucket,
      name,
      JSON.stringify(value, null, 2),
      'application/json'
    );
  if (problems.length) {
    // The copy is kept all the same, but last night's stays the one to
    // compare with until someone has looked.
    const found = `${target}/${stamp}.problems.json`;
    await putJson('save what was wrong', found, { key, problems, summary });
    throw new StepFailed(
      `check failed, see latest.json and ${found} in the bucket`
    );
  }
  await putJson('save the summary', latestKey, { key, summary });
  return 'saved, checks passed';
});
