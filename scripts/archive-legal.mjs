// Keeps every text a person can agree to in the terms archive (#1550,
// src/lib/text-archive.ts; what and from where: scripts/archive-terms.ts).
//
//   node scripts/archive-legal.mjs <production|dev> [--dry-run|--write] [--deploy]
//
// Two ways to run it:
//
// - Every deploy, before the database and the Workers (deploy.yml), with
//   `--write --deploy`: keeps each version the code lists and each box's
//   words, and what Buildbase publishes now. It stops the deploy, red, when
//   the archive can't be reached or a version the code lists has no text
//   anywhere (unless it's one of LOST_TEXTS), so nothing goes out that can
//   ask a person to agree to a text that isn't kept.
// - By hand, from the workflow "Run a data script" (docs/DATABASE.md): also
//   every version levuche.com has listed and every hash the records keep.
//   A dry run unless the options say --write. Its report's `missing` is the
//   owner's list: hashes whose text was found nowhere, with the tables that
//   keep them.
//
// The log is public: one line, done or failed, and the report's name, from
// scripts/data-script.mjs. A deploy that stops names the versions it lacks,
// which are public in the code. The archive is reached through Wrangler's
// remote binding to the bucket (no key of its own), so it is written as the
// app writes it: with its metadata, and only if nothing is there.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dataScript } from './data-script.mjs';
import { StepFailed } from './quiet-wrangler.mjs';
import {
  ARCHIVE_BUCKETS,
  archiveTexts,
  blocking,
  buildbaseDocs,
  draftCommits,
  fromRecords,
  listedTexts,
  RECORD_QUERIES,
  websiteDrafts,
  websiteVersions,
} from './archive-terms.ts';

const HOW = 'docs/DEPLOY.md, Terms archive';

/**
 * The archive's bucket as a Worker sees it. Tests set TEXT_ARCHIVE_PERSIST
 * to a folder, and get the same binding kept on this machine.
 */
async function openArchive(target) {
  const bucket = ARCHIVE_BUCKETS[target];
  const local = process.env.TEXT_ARCHIVE_PERSIST?.trim();
  const dir = mkdtempSync(join(tmpdir(), 'levuche-archive-'));
  const config = join(dir, 'wrangler.json');
  writeFileSync(
    config,
    JSON.stringify({
      name: 'levuche-terms-archive-script',
      compatibility_date: '2026-11-01',
      r2_buckets: [{ binding: 'ARCHIVE', bucket_name: bucket, remote: !local }],
    })
  );
  // Wrangler says nothing while the binding is open: the log is public.
  // Only here, since the database's answers come through Wrangler's output.
  const said = process.env.WRANGLER_LOG;
  // Wrangler's own level when none is set is `log`.
  const quiet = () => {
    process.env.WRANGLER_LOG = said ?? 'log';
  };
  process.env.WRANGLER_LOG = 'none';
  try {
    const { getPlatformProxy } = await import('wrangler');
    const proxy = await getPlatformProxy({
      configPath: config,
      envFiles: [],
      remoteBindings: !local,
      persist: local ? { path: local } : false,
    });
    return {
      bucket: proxy.env.ARCHIVE,
      close: () => proxy.dispose().finally(quiet),
    };
  } catch {
    quiet();
    throw new StepFailed(`couldn't open the terms archive ${bucket} (${HOW})`);
  }
}

/** fetch, with a limit, tried twice when the connection drops. */
const fetchFn = async (url, init) => {
  const once = () =>
    fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  try {
    return await once();
  } catch {
    return once();
  }
};

await dataScript(
  'archive-legal',
  async ({ target, write, words, query }) => {
    const deploy = words.includes('--deploy');
    const lists = [await listedTexts()];
    const candidates = [];
    if (!deploy) {
      lists.push(await websiteVersions(fetchFn).catch(() => []));
      const made = new Map(
        query(
          'read the list of tables',
          "SELECT name, sql FROM sqlite_master WHERE type = 'table'"
        ).map(({ name, sql }) => [name, sql])
      );
      const answers = RECORD_QUERIES.filter((one) =>
        new RegExp(`\\b${one.column}\\b`).test(made.get(one.table) ?? '')
      ).map((one) => ({
        table: one.table,
        kind: one.kind,
        rows: query(`read the hashes ${one.table} keeps`, one.sql),
      }));
      const records = fromRecords(answers);
      lists.push(records.wanted);
      candidates.push(...records.found);
    }
    const published = await buildbaseDocs({
      serverUrl:
        process.env.BUILDBASE_SERVER_URL?.trim() ||
        'https://api.console.buildbase.app',
      token:
        process.env.BUILDBASE_SCRIPTS_TOKEN?.trim() ||
        process.env.BUILDBASE_API_TOKEN?.trim(),
      fetchFn,
    });
    candidates.push(...published.found);
    const refs = ['main', 'dev'];
    if (!deploy) refs.push(...(await draftCommits(fetchFn).catch(() => [])));
    candidates.push(...(await websiteDrafts(fetchFn, refs).catch(() => [])));

    const archive = await openArchive(target);
    let report;
    try {
      report = await archiveTexts({
        bucket: archive.bucket,
        wanted: lists.flat(),
        candidates,
        write,
        unread: published.unread,
      });
    } catch (error) {
      throw new StepFailed(
        `the terms archive ${ARCHIVE_BUCKETS[target]} refused: ${
          error instanceof Error ? error.message : 'it broke'
        } (${HOW})`
      );
    } finally {
      await archive.close().catch(() => {});
    }
    const stop = blocking(report);
    if (deploy && stop.length)
      throw new StepFailed(
        `no text found for ${stop
          .map((one) => `${one.slug} ${one.version}`)
          .join(
            ', '
          )}, so it can't be kept before people can agree to it (${HOW})`
      );
    return { deploy, bucket: ARCHIVE_BUCKETS[target], ...report };
  },
  { options: ['--deploy'] }
);
// Wrangler's binding can keep this process waiting after the last word.
process.exit();
