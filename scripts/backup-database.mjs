// The nightly database backup (#560, .github/workflows/backup.yml). Exports
// the D1 database with Wrangler, checks the export (backupProblems in
// src/lib/backup-check.ts), and puts it, gzipped, in a private R2 bucket
// that only the team's Cloudflare account reaches. The bucket's own
// lifecycle rule deletes old copies (docs/DATABASE.md, Backups).
//
//   node scripts/backup-database.mjs <production|dev>
//
// Needs CLOUDFLARE_API_TOKEN with D1 read and R2 write, CLOUDFLARE_ACCOUNT_ID
// and BACKUP_BUCKET (a repository variable). Without BACKUP_BUCKET it says
// so and does nothing. The export holds creators' content: it's written
// only to this run's own temporary folder and the private bucket, never
// printed and never kept as a workflow artifact.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { backupProblems, summarizeExport } from '../src/lib/backup-check.ts';

const DATABASES = { production: 'levuche-app', dev: 'levuche-app-dev' };

const target = process.argv[2];
const database = DATABASES[target];
if (!database) {
  console.error('Say which database: production or dev.');
  process.exit(2);
}
const bucket = process.env.BACKUP_BUCKET?.trim();
if (!bucket) {
  console.log(
    '::notice::No BACKUP_BUCKET variable yet, so nothing was backed up (docs/DATABASE.md, Backups).'
  );
  process.exit(0);
}

const wrangler = (args) =>
  execFileSync('npx', ['wrangler', ...args], {
    env: { ...process.env, CI: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  }).toString();

const dir = mkdtempSync(join(tmpdir(), 'levuche-backup-'));
const sqlFile = join(dir, `${database}.sql`);
wrangler(['d1', 'export', database, '--remote', `--output=${sqlFile}`]);
const sql = readFileSync(sqlFile, 'utf8');
const summary = summarizeExport(sql);

// Last night's summary, to notice a table that suddenly lost its rows.
const latestKey = `${target}/latest.json`;
const previousFile = join(dir, 'previous.json');
let previous = null;
try {
  wrangler([
    'r2',
    'object',
    'get',
    `${bucket}/${latestKey}`,
    '--remote',
    `--file=${previousFile}`,
  ]);
  if (existsSync(previousFile))
    previous = JSON.parse(readFileSync(previousFile, 'utf8')).summary ?? null;
} catch {
  console.log('No earlier backup to compare with.');
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const key = `${target}/${stamp}.sql.gz`;
const gzFile = join(dir, 'backup.sql.gz');
writeFileSync(gzFile, gzipSync(sql));
wrangler([
  'r2',
  'object',
  'put',
  `${bucket}/${key}`,
  '--remote',
  `--file=${gzFile}`,
  '--content-type=application/gzip',
]);

const problems = backupProblems(summary, previous);
console.log(
  `Backed up ${database} to ${key}: ${summary.bytes} bytes, ` +
    Object.entries(summary.rows)
      .map(([table, rows]) => `${table} ${rows}`)
      .join(', ')
);
if (problems.length) {
  // The copy is kept all the same, but last night's stays the one to
  // compare with until someone has looked.
  for (const problem of problems) console.log(`::error::${problem}`);
  process.exit(1);
}

const latest = join(dir, 'latest.json');
writeFileSync(latest, JSON.stringify({ key, summary }, null, 2));
wrangler([
  'r2',
  'object',
  'put',
  `${bucket}/${latestKey}`,
  '--remote',
  `--file=${latest}`,
  '--content-type=application/json',
]);
