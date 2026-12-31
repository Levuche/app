// The nightly database backup's check (#560, .github/workflows/backup.yml,
// scripts/backup-database.mjs): what a `wrangler d1 export` file holds,
// table by table, and whether it looks like a whole database. Plain TS with
// no imports, so the script and `npm test` both read it.

/**
 * The tables a backup must hold, or it isn't a whole database: the pages,
 * and what people agreed to and bought.
 */
export const NEEDED_TABLES = [
  'sites',
  'pages',
  'blocks',
  'versions',
  'consents',
  'sale_confirmations',
  'buyer_consents',
  'service_orders',
  'selling_events',
] as const;

/**
 * Made by a migration still to come. The nightly job runs from dev for both
 * databases and production gets each migration later, so
 * scripts/backup-database.mjs asks for these by target: none yet.
 */
export const NEEDED_AFTER_0097 = [
  'order_origins',
  'seller_email_stops',
] as const;

/** Tables a migration dropped on purpose: never compared with last night. */
export const GONE_TABLES: readonly string[] = [];

/**
 * Tables the app trims by itself: the nightly job forgets a checkout nobody
 * paid after two days, with its answers (sites/src/service-night.ts), so on
 * a quiet database half the rows can leave in one night (#1666). An erased
 * buyer's messages and copies of emails go too (#1572,
 * src/lib/selling/erase-orders.ts). Their rows are never compared with last
 * night. They must still be there:
 * `NEEDED_TABLES`.
 */
export const TRIMMED_TABLES: readonly string[] = [
  'service_orders',
  'order_answers',
  'tip_messages',
  'buyer_email_recipients',
];

/** What a copy of the learners' database must hold (docs/COURSES.md). */
export const LEARNING_NEEDED_TABLES = [
  'learners',
  'learner_identities',
  'enrolments',
  'course_access',
  'access_holds',
  'item_progress',
  'learning_events',
  'attempts',
  'certificates',
] as const;

/**
 * There, the app itself clears who was playing after a day. An erased
 * person's rows go too, but one person isn't half of a table.
 */
export const LEARNING_TRIMMED_TABLES: readonly string[] = ['play_sessions'];

/** The sizes at which somebody should look (docs/DATABASE.md, Size). */
const SIZE_LINES = [
  { bytes: 3e9, name: '3 GB' },
  { bytes: 2e9, name: '2 GB' },
];

/** The highest line a database has passed, or null. */
export const sizeLinePassed = (bytes: number): string | null =>
  SIZE_LINES.find((line) => bytes >= line.bytes)?.name ?? null;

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
 * A table the app trims by itself (`trimmed`) loses rows on purpose.
 */
export function backupProblems(
  now: BackupSummary,
  previous: BackupSummary | null,
  {
    needs,
    notEmpty,
    gone = GONE_TABLES,
    trimmed = TRIMMED_TABLES,
  }: {
    needs: readonly string[];
    notEmpty: readonly string[];
    gone?: readonly string[];
    trimmed?: readonly string[];
  }
): string[] {
  const problems: string[] = [];
  if (!now.bytes) problems.push('The export is empty.');
  for (const table of needs)
    if (!now.tables.includes(table))
      problems.push(`The export has no ${table} table.`);
  for (const table of notEmpty)
    if (!now.rows[table]) problems.push(`The ${table} table is empty.`);
  if (previous)
    for (const [table, before] of Object.entries(previous.rows)) {
      if (gone.includes(table) || trimmed.includes(table)) continue;
      const after = now.rows[table] ?? 0;
      if (before >= 10 && after < before / 2)
        problems.push(
          `${table} went from ${before} rows to ${after} since the last backup.`
        );
    }
  return problems;
}
