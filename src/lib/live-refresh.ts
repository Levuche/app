/*
 * Keeping live sections up to date on live pages (#253): the sites Worker
 * reads each one's source again every few hours, and the page shows what's
 * new without a publish. A published version is never changed: what was
 * read is kept in live_reads (migrations/0092), and `withLiveReads` lays it
 * over the version when a page is drawn. The draft keeps what its creator
 * last read there.
 *
 * A run first notes the live sections of pages published lately, then
 * reads the ones that are due, a few at a time. Each is read as the live
 * version has it now: one that's gone, or whose link changed, starts again.
 * A read that gets nothing leaves the page as it was and waits longer each
 * time, so a site that's down, or gone, isn't asked over and over. When
 * YouTube, GitHub or npm limits how often it answers, the rest of the run
 * leaves it alone, and its sections are tried again an hour later.
 *
 * Whether a channel is live is asked on every run, for all the channels due
 * in one question, and apart from the rest, so neither holds up the other.
 * A page never goes on saying "live" once nobody can tell.
 *
 * Plain functions with the database, the bucket and `fetch` passed in, so
 * they run in the Worker and in tests.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { SiteSnapshot } from './db.ts';
import { REFRESH_USER } from './draft-saves.ts';
import { type FileBucket, sweepFiles } from './files.ts';
import { inTurns } from './in-turns.ts';
import {
  type LiveMiss,
  readLive,
  serviceOf,
  type SharedService,
} from './live-read.ts';
import {
  isLiveType,
  LIVE_SECTIONS,
  LIVE_TYPES,
  liveData,
  type LiveData,
  liveLink,
  type LiveShown,
  liveSource,
  type LiveType,
  offline,
} from './live-sections.ts';
import {
  streamsOf,
  type TwitchKey,
  type TwitchMiss,
  type TwitchStream,
} from './twitch.ts';

/**
 * Sections read in one run, the longest waiting first: a hundred an hour.
 * Each costs a few calls, and a few more for each new picture, within a
 * Worker run's limit of 1,000.
 */
export const RUN_LIMIT = 25;
/** Channels checked in one run for whether they're live: two questions. */
export const STATUS_LIMIT = 200;
/** Sections read at once. */
const AT_ONCE = 4;
/**
 * How far back a run looks for newly published pages: far more than the
 * time between runs, so a few missed ones lose nothing.
 */
const LOOK_BACK_HOURS = 24;
/** The longest wait after reads that got nothing, in hours. */
const MAX_WAIT_HOURS = 48;
/** The same for whether a channel is live, so a stream isn't missed. */
const MAX_STATUS_WAIT_HOURS = 1;
/** Checks that got nothing before a page stops saying "live". */
const STATUS_MISSES = 2;
/**
 * How long a section waits when YouTube, GitHub or npm says it has answered
 * us enough for now: GitHub's limit starts again every hour.
 */
export const LIMIT_WAIT_HOURS = 1;

/** How long Twitch may take to say who is live. */
const STATUS_MS = 8000;

const HOUR = 3_600_000;
const iso = (time: number) => new Date(time).toISOString();
const TYPES = JSON.stringify(LIVE_TYPES);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parsed = (json: string | null): unknown => {
  if (!json) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
};

interface Context {
  db: D1Database;
  bucket: FileBucket;
  appUrl: string;
  /** GitHub's key (GITHUB_TOKEN), when the Worker has one. */
  token?: string;
  /** Twitch's, when the Worker has one. */
  twitch?: TwitchKey;
  /** Who is live, as Twitch said for every channel due in this run. */
  streams?: Map<string, TwitchStream> | TwitchMiss;
  fetch?: typeof fetch;
  /** The shared services that said so in this run: asked no more in it. */
  limited?: Set<SharedService>;
}

/**
 * Notes the live sections of pages published, or put back live, lately.
 * One already noted stays as it is. Each is due an hour after it's noted:
 * the draft may have been read long before it was published. Whether a
 * channel is live is due at once.
 */
export async function noteLiveSections(
  db: D1Database,
  now = Date.now()
): Promise<number> {
  const { meta } = await db
    .prepare(
      `INSERT INTO live_reads (site_id, block_id, type, next_at)
       SELECT s.id, json_extract(b.value, '$.id'),
         json_extract(b.value, '$.type'),
         CASE json_extract(b.value, '$.type')
           WHEN 'live-status' THEN ?4 ELSE ?2 END
       FROM sites s
       JOIN versions v ON v.site_id = s.id AND v.number = s.live_version,
         json_each(v.snapshot, '$.pages') p,
         json_each(p.value, '$.blocks') b
       WHERE s.status = 'live' AND s.updated_at > ?1
         AND json_extract(b.value, '$.type') IN (SELECT value FROM json_each(?3))
       ON CONFLICT (site_id, block_id) DO NOTHING`
    )
    .bind(iso(now - LOOK_BACK_HOURS * HOUR), iso(now + HOUR), TYPES, iso(now))
    .run();
  return meta.changes;
}

/** A section that is due, with what its live version has now. */
interface DueRead {
  siteId: string;
  blockId: string;
  /** Its settings in the live version, or null when it isn't there. */
  type: string | null;
  props: Record<string, unknown> | null;
  source: string;
  data: string | null;
  readAt: string | null;
  misses: number;
}

/**
 * The sections due now, at most `limit`, the longest waiting first: the
 * ones that say whether a channel is live (`status`), or all the others. A
 * page that isn't live (offline, paused) waits, and is caught up once it is.
 */
export async function dueReads(
  db: D1Database,
  { now = Date.now(), limit = RUN_LIMIT, status = false } = {}
): Promise<DueRead[]> {
  const { results } = await db
    .prepare(
      `WITH due AS MATERIALIZED (
         SELECT r.* FROM live_reads r JOIN sites s ON s.id = r.site_id
         WHERE r.next_at <= ?1 AND s.status = 'live'
           AND (r.type = 'live-status') = ?3
         ORDER BY r.next_at LIMIT ?2)
       SELECT due.site_id AS siteId, due.block_id AS blockId, due.source,
         due.data, due.read_at AS readAt, due.misses,
         (SELECT json_object('type', json_extract(b.value, '$.type'),
            'props', json_extract(b.value, '$.props'))
          FROM sites s
          JOIN versions v ON v.site_id = s.id AND v.number = s.live_version,
            json_each(v.snapshot, '$.pages') p,
            json_each(p.value, '$.blocks') b
          WHERE s.id = due.site_id
            AND json_extract(b.value, '$.id') = due.block_id) AS block
       FROM due`
    )
    .bind(iso(now), limit, status ? 1 : 0)
    .all<Omit<DueRead, 'type' | 'props'> & { block: string | null }>();
  return results.map(({ block, ...row }) => {
    const live = parsed(block);
    return {
      ...row,
      type: isRecord(live) && typeof live.type === 'string' ? live.type : null,
      props: isRecord(live) && isRecord(live.props) ? live.props : null,
    };
  });
}

export type ReadOutcome = 'updated' | 'same' | 'missed' | 'limited' | 'gone';

/** How long until a section is read again, after `misses` in a row. */
export const waitHours = (type: LiveType, misses: number) =>
  Math.min(
    LIVE_SECTIONS[type].hours * 2 ** Math.min(misses, 8),
    type === 'live-status' ? MAX_STATUS_WAIT_HOURS : MAX_WAIT_HOURS
  );

/** Reads one due section and keeps what it shows now. */
export async function refreshRead(
  context: Context,
  due: DueRead,
  now = Date.now()
): Promise<ReadOutcome> {
  const { db } = context;
  const { siteId, blockId, type, props } = due;
  const link = type && props && isLiveType(type) ? liveLink(type, props) : '';
  const source =
    type && isLiveType(type) && link ? liveSource(type, link) : null;
  if (!type || !isLiveType(type) || !props || !source) {
    await db
      .prepare('DELETE FROM live_reads WHERE site_id = ?1 AND block_id = ?2')
      .bind(siteId, blockId)
      .run();
    return 'gone';
  }
  const service = serviceOf(type);
  // Not this section's doing, so it doesn't count as one of its misses.
  const waitForLimit = async () => {
    await db
      .prepare(
        'UPDATE live_reads SET next_at = ?3 WHERE site_id = ?1 AND block_id = ?2'
      )
      .bind(siteId, blockId, iso(now + LIMIT_WAIT_HOURS * HOUR))
      .run();
    return 'limited' as const;
  };
  if (service && context.limited?.has(service)) return waitForLimit();
  let limited = false;
  // What the page shows now: the last read here, or what was published.
  const published = liveData(type, props.data);
  const own = due.source === source ? liveData(type, parsed(due.data)) : null;
  const newer =
    own && due.readAt && due.readAt > String(props.updatedAt ?? '')
      ? own
      : null;
  const before: LiveData | null =
    newer ?? (published?.of === source ? published : own);
  const read: LiveData | LiveMiss = await readLive(type, link, {
    db,
    bucket: context.bucket,
    siteId,
    by: REFRESH_USER,
    appUrl: context.appUrl,
    token: context.token,
    twitch: context.twitch,
    streams: context.streams,
    fetch: context.fetch,
    previous: before,
    now,
    onLimit: () => void (limited = true),
  }).catch(() => 'unread' as const);
  const missed = typeof read === 'string';
  if (missed && limited && service) {
    context.limited?.add(service);
    return waitForLimit();
  }
  const misses = missed ? due.misses + 1 : 0;
  // "Live" isn't left standing when nobody can say so any more.
  const stopped =
    missed && type === 'live-status' && misses >= STATUS_MISSES && before
      ? {
          of: before.of,
          shown: offline(before.shown as LiveShown['live-status']),
        }
      : null;
  const data = missed ? (stopped ?? before) : read;
  const shown = (one: LiveData | null) => JSON.stringify(one?.shown ?? null);
  // A version says whether its channel was live when it went out, which the
  // first check since always takes the place of.
  const changed =
    (!missed && type === 'live-status' && !newer) ||
    ((!missed || stopped !== null) && shown(data) !== shown(before));
  await db
    .prepare(
      `UPDATE live_reads SET type = ?3, source = ?4, data = ?5,
         read_at = coalesce(?6, read_at), next_at = ?7, misses = ?8,
         changed_at = CASE WHEN ?9 THEN ?10 ELSE changed_at END
       WHERE site_id = ?1 AND block_id = ?2`
    )
    .bind(
      siteId,
      blockId,
      type,
      source,
      data ? JSON.stringify(data) : null,
      // A miss keeps the time of what it still has.
      missed && !changed ? (newer ? due.readAt : null) : iso(now),
      iso(now + waitHours(type, misses) * HOUR),
      misses,
      changed ? 1 : 0,
      iso(now)
    )
    .run();
  return missed ? 'missed' : changed ? 'updated' : 'same';
}

/** What a run did, for its log line. */
export type RefreshRun = Record<ReadOutcome, number> & {
  noted: number;
  failed: number;
};

/**
 * One run: notes what was published lately, reads what's due, and clears
 * the pictures no page shows any more from the sites that changed. One that
 * fails in any way waits like one that got nothing.
 */
export async function runLiveRefresh(
  context: Context,
  { now = Date.now(), limit = RUN_LIMIT } = {}
): Promise<RefreshRun> {
  const run: RefreshRun = {
    noted: await noteLiveSections(context.db, now),
    updated: 0,
    same: 0,
    missed: 0,
    limited: 0,
    gone: 0,
    failed: 0,
  };
  const changed = new Set<string>();
  const inRun: Context = { ...context, limited: new Set() };
  const channels = await dueReads(context.db, {
    now,
    limit: STATUS_LIMIT,
    status: true,
  });
  const logins = channels.flatMap(({ type, props }) => {
    const source =
      type === 'live-status' && props
        ? liveSource(type, liveLink(type, props))
        : null;
    return source ? [source.slice('twitch:'.length)] : [];
  });
  if (logins.length && context.twitch)
    inRun.streams = await streamsOf(logins, {
      key: context.twitch,
      fetch: context.fetch,
      timeoutMs: STATUS_MS,
    });
  await inTurns(
    [...channels, ...(await dueReads(context.db, { now, limit }))],
    AT_ONCE,
    async (due) => {
      try {
        const outcome = await refreshRead(inRun, due, now);
        run[outcome] += 1;
        if (outcome === 'updated' || outcome === 'gone')
          changed.add(due.siteId);
      } catch {
        run.failed += 1;
        await context.db
          .prepare(
            `UPDATE live_reads SET next_at = ?3, misses = misses + 1
             WHERE site_id = ?1 AND block_id = ?2`
          )
          .bind(due.siteId, due.blockId, iso(now + 12 * HOUR))
          .run()
          .catch(() => {});
      }
    }
  );
  for (const siteId of changed)
    await sweepFiles(context.db, context.bucket, siteId).catch(() => 0);
  return run;
}

/**
 * `snapshot` with each live section showing what was read since it was
 * published, for the sites Worker to draw. Only a read newer than the
 * version's own, from the same source, counts. The Worker asks only for a
 * site that has any (`liveReadAt`, from findSite), so other pages cost
 * nothing more.
 */
export async function withLiveReads(
  db: D1Database,
  siteId: string,
  snapshot: SiteSnapshot
): Promise<SiteSnapshot> {
  const { results } = await db
    .prepare(
      `SELECT block_id AS blockId, type, data, read_at AS readAt
       FROM live_reads WHERE site_id = ?1 AND changed_at IS NOT NULL`
    )
    .bind(siteId)
    .all<{ blockId: string; type: string; data: string; readAt: string }>();
  const reads = new Map(results.map((row) => [row.blockId, row]));
  if (!reads.size) return snapshot;
  return {
    ...snapshot,
    pages: snapshot.pages.map((page) => ({
      ...page,
      blocks: page.blocks.map((block) => {
        const read = reads.get(block.id);
        const { type } = block;
        if (!read || read.type !== type || !isLiveType(type)) return block;
        const props = isRecord(block.props) ? block.props : {};
        const data = liveData(type, parsed(read.data));
        if (
          !data ||
          data.of !== liveSource(type, liveLink(type, props)) ||
          !(read.readAt > String(props.updatedAt ?? ''))
        )
          return block;
        return { ...block, props: { ...props, data, updatedAt: read.readAt } };
      }),
    })),
  };
}
