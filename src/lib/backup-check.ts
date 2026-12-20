// The nightly database backup's check (#560, .github/workflows/backup.yml,
// scripts/backup-database.mjs): what a `wrangler d1 export` file holds,
// table by table, and whether it looks like a whole database. Plain TS with
// no imports, so the script and `npm test` both read it.

/** The tables a backup must hold, or it isn't a whole database. */
export const REQUIRED_TABLES = ['sites', 'pages', 'blocks'] as const;

export interface BackupSummary {
  bytes: number;
  /** Rows per table, from the INSERT lines. */
  rows: Record<string, number>;
  /** Tables the export creates. */
  tables: string[];
}

const CREATE = /^CREATE TABLE (?:IF NOT EXISTS )?["`]?([\w-]+)["`]?/;
const INSERT = /^INSERT INTO ["`]?([\w-]+)["`]?/;

/** Tables and row counts in an export, one statement a line. */
export function summarizeExport(sql: string): BackupSummary {
  const rows: Record<string, number> = {};
  const tables: string[] = [];
  for (const line of sql.split('\n')) {
    const created = CREATE.exec(line)?.[1];
    if (created) {
      tables.push(created);
      continue;
    }
    const into = INSERT.exec(line)?.[1];
    if (into) rows[into] = (rows[into] ?? 0) + 1;
  }
  return { bytes: new TextEncoder().encode(sql).byteLength, rows, tables };
}

/**
 * What's wrong with a backup, in plain words, or nothing. `previous` is
 * last night's summary: a table that lost more than half its rows
 * overnight is worth a look before last night's copy is the only good one.
 */
export function backupProblems(
  now: BackupSummary,
  previous?: BackupSummary | null
): string[] {
  const problems: string[] = [];
  if (!now.bytes) problems.push('The export is empty.');
  for (const table of REQUIRED_TABLES)
    if (!now.tables.includes(table))
      problems.push(`The export has no ${table} table.`);
  if (!now.rows.sites) problems.push('The export has no sites in it.');
  if (previous)
    for (const [table, before] of Object.entries(previous.rows)) {
      const after = now.rows[table] ?? 0;
      if (before >= 10 && after < before / 2)
        problems.push(
          `${table} went from ${before} rows to ${after} since the last backup.`
        );
    }
  return problems;
}
