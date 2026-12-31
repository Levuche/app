/*
 * Files inside lessons: video, sound, PDFs, pictures, captions. Private, in
 * tables of their own (docs/COURSES.md, "Files"). The sweep of a page's
 * public pictures never sees them; one of these goes only when nothing shows
 * it, not a draft, not any published version.
 *
 * The rows are here. The bytes, and talking to a video's host, are not.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { newId } from './ids.ts';
import {
  type Refusal,
  refused,
  type Refused,
  type Scope,
} from './store-parts.ts';
import {
  CHECK_STATES,
  type CheckState,
  MEDIA_KINDS,
  MEDIA_STATES,
  type MediaKind,
  type MediaState,
  readState,
  TRACK_KINDS,
  TRACK_SOURCES,
  type TrackKind,
  type TrackSource,
  USED_BY,
  type UsedBy,
} from './words.ts';

/** Where a lesson's file is in the private bucket. */
export const COURSE_FILES = 'course-files/';
export const courseFileKey = (id: string) => `${COURSE_FILES}${id}`;
/**
 * Where a file waits until it was looked at for malware. Only then is it
 * copied to its own key, so nothing under that one was never checked, and
 * whoever still holds the upload's address can't change it there.
 */
export const COURSE_UPLOADS = `${COURSE_FILES}incoming/`;
export const courseUploadKey = (id: string) => `${COURSE_UPLOADS}${id}`;
export const courseTrackKey = (mediaId: string, trackId: string) =>
  `${COURSE_FILES}${mediaId}/${trackId}`;

export interface Media {
  id: string;
  siteId: string;
  kind: MediaKind | 'unknown';
  state: MediaState;
  failReason: string | null;
  /** `r2`, or the video host's word. */
  store: string;
  /** Private: never on a page or in a log. */
  storeKey: string;
  playbackKey: string | null;
  fileName: string;
  mime: string | null;
  bytes: number | null;
  sha256: string | null;
  seconds: number | null;
  width: number | null;
  height: number | null;
  posterSeconds: number | null;
  check: CheckState;
  replacedBy: string | null;
  lastOpenedAt: string | null;
  createdBy: string;
  createdAt: string;
  deletedAt: string | null;
}
/** One that is to be deleted, with its captions' keys. */
export type RemovedMedia = Media & { trackKeys: string[] };
export interface Track {
  id: string;
  mediaId: string;
  kind: TrackKind | 'unknown';
  language: string;
  source: TrackSource;
  checkedAt: string | null;
  checkedBy: string | null;
  storeKey: string;
  isDefault: boolean;
}
export interface MediaUse {
  usedBy: UsedBy | 'unknown';
  usedId: string;
  /** Null: the draft. */
  versionId: string | null;
  blockId: string;
}

export const MEDIA_COLUMNS = `m.id, m.site_id AS siteId, m.kind, m.state,
  m.fail_reason AS failReason, m.store, m.store_key AS storeKey,
  m.playback_key AS playbackKey, m.file_name AS fileName, m.mime, m.bytes,
  m.sha256, m.seconds, m.width, m.height, m.poster_seconds AS posterSeconds,
  m.check_state AS "check", m.replaced_by AS replacedBy,
  m.last_opened_at AS lastOpenedAt, m.created_by AS createdBy,
  m.created_at AS createdAt, m.deleted_at AS deletedAt`;
type MediaRow = Omit<Media, 'kind' | 'state' | 'check'> & {
  kind: string;
  state: string;
  check: string;
};
export const toMedia = (row: MediaRow): Media => ({
  ...row,
  kind: (MEDIA_KINDS as readonly string[]).includes(row.kind)
    ? (row.kind as MediaKind)
    : 'unknown',
  // What isn't known isn't ready, and isn't clear.
  state: readState(MEDIA_STATES, row.state, 'failed'),
  check: readState(CHECK_STATES, row.check, 'waiting'),
});
export const TRACK_COLUMNS = `t.id, t.media_id AS mediaId, t.kind, t.language,
  t.source, t.checked_at AS checkedAt, t.checked_by AS checkedBy,
  t.store_key AS storeKey, t.is_default AS isDefault`;
type TrackRow = Omit<Track, 'kind' | 'source' | 'isDefault'> & {
  kind: string;
  source: string;
  isDefault: 0 | 1;
};
export const toTrack = (row: TrackRow): Track => ({
  ...row,
  kind: (TRACK_KINDS as readonly string[]).includes(row.kind)
    ? (row.kind as TrackKind)
    : 'unknown',
  source: readState(TRACK_SOURCES, row.source, 'automatic'),
  isDefault: row.isDefault === 1,
});

/** Whether a learner may be shown it now. */
export const mediaReady = (
  media: Pick<Media, 'state' | 'check' | 'deletedAt'>
) =>
  (media.state === 'ready' || media.state === 'replaced') &&
  media.check === 'clear' &&
  media.deletedAt === null;

export interface NewMedia {
  /** Made with newId() where the key in the store needs it first. */
  id?: string;
  kind: MediaKind;
  store: string;
  storeKey: string;
  fileName: string;
  mime?: string | null;
  /** As promised, until the file is here. */
  bytes?: number | null;
  seconds?: number | null;
  by: string;
}
export interface MediaChanges {
  state?: Exclude<MediaState, 'removed'>;
  failReason?: string | null;
  storeKey?: string;
  playbackKey?: string | null;
  mime?: string | null;
  bytes?: number | null;
  sha256?: string | null;
  seconds?: number | null;
  width?: number | null;
  height?: number | null;
  posterSeconds?: number | null;
  check?: CheckState;
  replacedBy?: string | null;
  lastOpenedAt?: string | null;
}
const COLUMNS: Record<keyof MediaChanges, string> = {
  state: 'state',
  failReason: 'fail_reason',
  storeKey: 'store_key',
  playbackKey: 'playback_key',
  mime: 'mime',
  bytes: 'bytes',
  sha256: 'sha256',
  seconds: 'seconds',
  width: 'width',
  height: 'height',
  posterSeconds: 'poster_seconds',
  check: 'check_state',
  replacedBy: 'replaced_by',
  lastOpenedAt: 'last_opened_at',
};

/**
 * What one page's team sees and does: held to its workspace, and to whoever
 * sells there now, as its courses are.
 */
export function mediaStore(
  db: D1Database,
  { workspaceId }: Scope,
  clock: () => Date = () => new Date()
) {
  const now = () => clock().toISOString();
  const MINE = `m.deleted_at IS NULL AND EXISTS (SELECT 1 FROM sites s
    WHERE s.id = m.site_id AND s.workspace_id = ?1 AND s.status != 'deleted'
      AND s.seller_ref = m.seller_id)`;

  async function get(id: string): Promise<Media | null> {
    const row = await db
      .prepare(
        `SELECT ${MEDIA_COLUMNS} FROM course_media m WHERE m.id = ?2 AND ${MINE}`
      )
      .bind(workspaceId, id)
      .first<MediaRow>();
    return row && toMedia(row);
  }

  return {
    get,

    /** The page's files, the newest first; `before` a createdAt for more. */
    async list({
      kind,
      before,
      limit = 100,
    }: { kind?: MediaKind; before?: string; limit?: number } = {}): Promise<
      Media[]
    > {
      const { results } = await db
        .prepare(
          `SELECT ${MEDIA_COLUMNS} FROM course_media m
           WHERE ${MINE} AND (?2 IS NULL OR m.kind = ?2)
             AND (?3 IS NULL OR m.created_at < ?3)
           ORDER BY m.created_at DESC, m.id LIMIT ?4`
        )
        .bind(workspaceId, kind ?? null, before ?? null, Math.min(limit, 200))
        .all<MediaRow>();
      return results.map(toMedia);
    },

    /** Some files by id, the newest first; those not theirs are left out. */
    async some(ids: readonly string[]): Promise<Media[]> {
      const { results } = await db
        .prepare(
          `SELECT ${MEDIA_COLUMNS} FROM course_media m
           WHERE ${MINE} AND m.id IN (SELECT value FROM json_each(?2))
           ORDER BY m.created_at DESC, m.id`
        )
        .bind(workspaceId, JSON.stringify(ids))
        .all<MediaRow>();
      return results.map(toMedia);
    },

    /** How many uploads were started since a moment, gone ones too. */
    async startedSince(since: string): Promise<number> {
      const row = await db
        .prepare(
          `SELECT count(*) AS n FROM course_media m JOIN sites s ON s.id = m.site_id
           WHERE s.workspace_id = ?1 AND m.created_at > ?2`
        )
        .bind(workspaceId, since)
        .first<{ n: number }>();
      return row?.n ?? 0;
    },

    /**
     * Room taken or promised: bytes in our bucket, and seconds at the
     * video's host. One that failed takes none.
     */
    async stored(): Promise<{ bytes: number; seconds: number }> {
      const row = await db
        .prepare(
          `SELECT coalesce(sum(CASE WHEN m.store = 'r2' THEN m.bytes END), 0)
               AS bytes,
             coalesce(sum(CASE WHEN m.store <> 'r2' THEN m.seconds END), 0)
               AS seconds
           FROM course_media m WHERE ${MINE} AND m.state <> 'failed'`
        )
        .bind(workspaceId)
        .first<{ bytes: number; seconds: number }>();
      return row ?? { bytes: 0, seconds: 0 };
    },

    /**
     * A row for a file that is on its way. Null: not this workspace's page,
     * or nobody sells there yet.
     */
    async add(input: NewMedia): Promise<string | null> {
      const id = input.id ?? newId();
      const { meta } = await db
        .prepare(
          `INSERT INTO course_media (id, site_id, seller_id, kind, state, store,
             store_key, file_name, mime, bytes, created_by, created_at, seconds)
           SELECT ?2, s.id, s.seller_ref, ?3, 'waiting', ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11
           FROM sites s WHERE s.workspace_id = ?1 AND s.status != 'deleted'
             AND s.seller_ref IS NOT NULL`
        )
        .bind(
          workspaceId,
          id,
          input.kind,
          input.store,
          input.storeKey,
          input.fileName.trim().slice(0, 200) || 'file',
          input.mime ?? null,
          input.bytes ?? null,
          input.by,
          now(),
          input.seconds ?? null
        )
        .run();
      return meta.changes ? id : null;
    },

    async rename(
      id: string,
      fileName: string
    ): Promise<{ ok: true } | Refused> {
      const name = fileName.trim();
      if (!name || name.length > 200)
        return refused('bad-value', [{ at: 'fileName', what: 'bad-value' }]);
      if (!(await get(id))) return refused('gone');
      await db
        .prepare('UPDATE course_media SET file_name = ?2 WHERE id = ?1')
        .bind(id, name)
        .run();
      return { ok: true };
    },

    /** Where a file is shown, so a creator can take it out there first. */
    async uses(id: string): Promise<MediaUse[]> {
      if (!(await get(id))) return [];
      return usesOf(db, id);
    },

    /**
     * Marks a file to be deleted (mediaJobs deletes the bytes, then the
     * row). `in-use` while a draft or any published version shows it.
     */
    async remove(
      id: string
    ): Promise<{ ok: true } | Refused<Refusal | 'in-use'>> {
      if (!(await get(id))) return refused('gone');
      const { meta } = await db.prepare(REMOVE_UNUSED).bind(id, now()).run();
      return meta.changes ? { ok: true } : refused('in-use');
    },

    /**
     * The files in a teacher's reply to one try, written again whole. The
     * reply itself is in the learners' database (attempts.feedback_json).
     */
    async useInAttempt(
      attemptId: string,
      mediaIds: readonly string[]
    ): Promise<{ ok: true } | Refused> {
      const ids = [...new Set(mediaIds)];
      for (const id of ids)
        if (!(await get(id)))
          return refused('bad-value', [
            { at: `media.${id}`, what: 'bad-value' },
          ]);
      await db.batch([
        db
          .prepare(
            `DELETE FROM course_media_uses
             WHERE used_by = 'attempt' AND used_id = ?1`
          )
          .bind(attemptId),
        db
          .prepare(
            `INSERT INTO course_media_uses (used_by, used_id, media_id)
             SELECT 'attempt', ?1, value FROM json_each(?2)`
          )
          .bind(attemptId, JSON.stringify(ids)),
      ]);
      return { ok: true };
    },

    async tracks(mediaId: string): Promise<Track[]> {
      return (await get(mediaId)) ? tracksOf(db, [mediaId]) : [];
    },

    /**
     * Keeps captions, a transcript or chapters: one of each language, the
     * new one in place of the old, whose key is answered to delete.
     */
    async saveTrack(
      mediaId: string,
      track: {
        /** Made with newId() where the key needs it first. */
        id?: string;
        kind: TrackKind;
        language: string;
        source: TrackSource;
        storeKey: string;
        isDefault?: boolean;
      }
    ): Promise<{ ok: true; id: string; oldKey: string | null } | Refused> {
      if (!(await get(mediaId))) return refused('gone');
      const id = track.id ?? newId();
      const [old] = await db.batch<{ storeKey: string }>([
        db
          .prepare(
            `DELETE FROM course_media_tracks
             WHERE media_id = ?1 AND kind = ?2 AND language = ?3
             RETURNING store_key AS storeKey`
          )
          .bind(mediaId, track.kind, track.language),
        db
          .prepare(
            `INSERT INTO course_media_tracks (id, media_id, kind, language, source, store_key, is_default)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
          )
          .bind(
            id,
            mediaId,
            track.kind,
            track.language,
            track.source,
            track.storeKey,
            track.isDefault ? 1 : 0
          ),
      ]);
      const oldKey = old.results[0]?.storeKey ?? null;
      return {
        ok: true,
        id,
        oldKey: oldKey === track.storeKey ? null : oldKey,
      };
    },

    /** Someone looked at the captions and says they're right. */
    async checkTrack(
      mediaId: string,
      trackId: string,
      by: string
    ): Promise<{ ok: true } | Refused> {
      if (!(await get(mediaId))) return refused('gone');
      const { meta } = await db
        .prepare(
          `UPDATE course_media_tracks SET checked_at = ?3, checked_by = ?4
           WHERE id = ?1 AND media_id = ?2`
        )
        .bind(trackId, mediaId, now(), by)
        .run();
      return meta.changes ? { ok: true } : refused('gone');
    },

    /** Takes a track away; answers its key, to delete the file. */
    async removeTrack(
      mediaId: string,
      trackId: string
    ): Promise<{ ok: true; key: string } | Refused> {
      if (!(await get(mediaId))) return refused('gone');
      const row = await db
        .prepare(
          `DELETE FROM course_media_tracks WHERE id = ?1 AND media_id = ?2
           RETURNING store_key AS key`
        )
        .bind(trackId, mediaId)
        .first<{ key: string }>();
      return row ? { ok: true, key: row.key } : refused('gone');
    },
  };
}
export type MediaStore = ReturnType<typeof mediaStore>;

/** In one step with the look for uses, so nothing starts using it between. */
const REMOVE_UNUSED = `UPDATE course_media SET state = 'removed', deleted_at = ?2
  WHERE id = ?1 AND deleted_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM course_media_uses u WHERE u.media_id = course_media.id)`;

async function usesOf(db: D1Database, id: string): Promise<MediaUse[]> {
  const { results } = await db
    .prepare(
      `SELECT used_by AS usedBy, used_id AS usedId, version_id AS versionId,
         block_id AS blockId FROM course_media_uses WHERE media_id = ?1
       ORDER BY used_by, used_id, version_id, block_id LIMIT 500`
    )
    .bind(id)
    .all<{
      usedBy: string;
      usedId: string;
      versionId: string;
      blockId: string;
    }>();
  return results.map((row) => ({
    ...row,
    usedBy: (USED_BY as readonly string[]).includes(row.usedBy)
      ? (row.usedBy as UsedBy)
      : 'unknown',
    versionId: row.versionId || null,
  }));
}

export async function tracksOf(
  db: D1Database,
  mediaIds: readonly string[]
): Promise<Track[]> {
  const { results } = await db
    .prepare(
      `SELECT ${TRACK_COLUMNS} FROM course_media_tracks t
       WHERE t.media_id IN (SELECT value FROM json_each(?1))
       ORDER BY t.kind, t.is_default DESC, t.language`
    )
    .bind(JSON.stringify(mediaIds))
    .all<TrackRow>();
  return results.map(toTrack);
}

/**
 * For our own jobs and the video host's signed messages, never for a
 * person's request: not held to a workspace.
 */
export function mediaJobs(
  db: D1Database,
  clock: () => Date = () => new Date()
) {
  const now = () => clock().toISOString();
  const some = async (where: string, ...values: (string | number)[]) =>
    (
      await db
        .prepare(`SELECT ${MEDIA_COLUMNS} FROM course_media m WHERE ${where}`)
        .bind(...values)
        .all<MediaRow>()
    ).results.map(toMedia);
  return {
    async byStoreKey(store: string, key: string): Promise<Media | null> {
      const row = await db
        .prepare(
          `SELECT ${MEDIA_COLUMNS} FROM course_media m
           WHERE m.store = ?1 AND m.store_key = ?2`
        )
        .bind(store, key)
        .first<MediaRow>();
      return row && toMedia(row);
    },

    async byId(id: string): Promise<Media | null> {
      const row = await db
        .prepare(`SELECT ${MEDIA_COLUMNS} FROM course_media m WHERE m.id = ?1`)
        .bind(id)
        .first<MediaRow>();
      return row && toMedia(row);
    },

    /**
     * Writes what a host or a check said. False when it's gone or removed,
     * or, with `from`, no longer in one of those states: two messages at
     * once, or an old one after a new one, then change nothing.
     */
    async update(
      id: string,
      changes: MediaChanges,
      from?: readonly MediaState[]
    ): Promise<boolean> {
      const entries = (
        Object.entries(changes) as [
          keyof MediaChanges,
          string | number | null | undefined,
        ][]
      ).filter(([, value]) => value !== undefined);
      if (!entries.length) return true;
      const { meta } = await db
        .prepare(
          `UPDATE course_media SET ${entries
            .map(([name], i) => `${COLUMNS[name]} = ?${i + 2}`)
            .join(', ')} WHERE id = ?1 AND deleted_at IS NULL${
            from
              ? ` AND state IN (SELECT value FROM json_each(?${entries.length + 2}))`
              : ''
          }`
        )
        .bind(
          id,
          ...entries.map(([, value]) => value as string | number | null),
          ...(from ? [JSON.stringify(from)] : [])
        )
        .run();
      return meta.changes > 0;
    },

    /**
     * Notes since when nothing shows a file, and forgets it for one that is
     * shown again. Run before removeUnused.
     */
    async noteUnused(): Promise<void> {
      const shown = `EXISTS (SELECT 1 FROM course_media_uses u
        WHERE u.media_id = course_media.id)`;
      await db.batch([
        db.prepare(
          `UPDATE course_media SET unused_since = NULL
           WHERE unused_since IS NOT NULL AND ${shown}`
        ),
        db
          .prepare(
            `UPDATE course_media SET unused_since = ?1
             WHERE unused_since IS NULL AND deleted_at IS NULL AND NOT ${shown}`
          )
          .bind(now()),
      ]);
    },

    /**
     * Marks files to be deleted that nothing has shown since `before`, by
     * noteUnused: one may be between its upload and the save of its lesson,
     * or taken out by mistake. How many.
     */
    async removeUnused(before: string, limit = 50): Promise<number> {
      const { meta } = await db
        .prepare(
          `UPDATE course_media SET state = 'removed', deleted_at = ?3
           WHERE id IN (SELECT m.id FROM course_media m
             WHERE m.deleted_at IS NULL AND m.unused_since < ?1
               AND NOT EXISTS (SELECT 1 FROM course_media_uses u
                 WHERE u.media_id = m.id)
             ORDER BY m.unused_since LIMIT ?2)`
        )
        .bind(before, limit, now())
        .run();
      return meta.changes;
    },

    /** Files still on their way that were started before a moment. */
    async unsettled(before: string, limit = 100): Promise<Media[]> {
      return some(
        `m.state IN ('waiting', 'uploading', 'processing')
         AND m.created_at < ?1 ORDER BY m.created_at DESC LIMIT ?2`,
        before,
        limit
      );
    },

    /** Files here that nobody has looked at for malware since `before`. */
    async unchecked(before: string, limit = 20): Promise<Media[]> {
      return some(
        `m.store = 'r2' AND m.state = 'ready' AND m.check_state = 'waiting'
         AND m.created_at < ?1 ORDER BY m.created_at LIMIT ?2`,
        before,
        limit
      );
    },

    /** Videos made since a moment that have no captions yet. */
    async withoutCaptions(since: string, limit = 50): Promise<Media[]> {
      return some(
        `m.store <> 'r2' AND m.state = 'ready' AND m.created_at > ?1
         AND NOT EXISTS (SELECT 1 FROM course_media_tracks t
           WHERE t.media_id = m.id AND t.kind = 'captions')
         ORDER BY m.created_at DESC LIMIT ?2`,
        since,
        limit
      );
    },

    /** Videos we refused that the host still has: delete them there. */
    async failedAtHost(limit = 50): Promise<Media[]> {
      return some(
        `m.store <> 'r2' AND m.state = 'failed' AND m.playback_key IS NOT NULL
         LIMIT ?1`,
        limit
      );
    },

    /** Seconds of video a page's seller keeps or was promised, but for one. */
    async storedBeside(media: Media): Promise<number> {
      const row = await db
        .prepare(
          `SELECT coalesce(sum(m.seconds), 0) AS seconds
           FROM course_media m JOIN course_media me ON me.id = ?1
           WHERE m.site_id = me.site_id AND m.seller_id = me.seller_id
             AND m.id <> me.id AND m.store <> 'r2' AND m.deleted_at IS NULL
             AND m.state <> 'failed'`
        )
        .bind(media.id)
        .first<{ seconds: number }>();
      return row?.seconds ?? 0;
    },

    /** Seconds of video each page keeps, whoever sold there. */
    async storedBySite(): Promise<Map<string, number>> {
      const { results } = await db
        .prepare(
          `SELECT m.site_id AS siteId, sum(m.seconds) AS seconds
           FROM course_media m WHERE m.store <> 'r2' AND m.deleted_at IS NULL
             AND m.state <> 'failed'
           GROUP BY m.site_id HAVING seconds > 0`
        )
        .all<{ siteId: string; seconds: number }>();
      return new Map(results.map((one) => [one.siteId, one.seconds]));
    },

    /**
     * Keeps captions the host wrote. False when that language has captions
     * already: what a person uploaded or changed is never written over.
     */
    async keepAutomatic(
      mediaId: string,
      track: { id: string; language: string; storeKey: string }
    ): Promise<boolean> {
      const { meta } = await db
        .prepare(
          `INSERT INTO course_media_tracks (id, media_id, kind, language, source, store_key, is_default)
           SELECT ?2, m.id, 'captions', ?3, 'automatic', ?4,
             NOT EXISTS (SELECT 1 FROM course_media_tracks t
               WHERE t.media_id = m.id AND t.kind = 'captions')
           FROM course_media m WHERE m.id = ?1 AND m.deleted_at IS NULL
           ON CONFLICT (media_id, kind, language) DO NOTHING`
        )
        .bind(mediaId, track.id, track.language, track.storeKey)
        .run();
      return meta.changes > 0;
    },

    /**
     * Files whose bytes must go now: delete them, their tracks' too, at
     * their store, then `forget` them. With an id, that one only.
     */
    async toDelete(limit = 50, id?: string): Promise<RemovedMedia[]> {
      const { results } = await db
        .prepare(
          `SELECT ${MEDIA_COLUMNS} FROM course_media m
           WHERE m.deleted_at IS NOT NULL AND (?2 IS NULL OR m.id = ?2)
           ORDER BY m.deleted_at LIMIT ?1`
        )
        .bind(limit, id ?? null)
        .all<MediaRow>();
      const tracks = await tracksOf(
        db,
        results.map((one) => one.id)
      );
      return results.map((row) => ({
        ...toMedia(row),
        trackKeys: tracks
          .filter((track) => track.mediaId === row.id)
          .map((track) => track.storeKey),
      }));
    },

    /** Replies to these tries are gone (an erased learner): free their files. */
    async freeAttempts(attemptIds: readonly string[]): Promise<void> {
      await db
        .prepare(
          `DELETE FROM course_media_uses WHERE used_by = 'attempt'
           AND used_id IN (SELECT value FROM json_each(?1))`
        )
        .bind(JSON.stringify(attemptIds))
        .run();
    },

    /** Their bytes are gone: the rows go too. */
    async forget(ids: readonly string[]): Promise<void> {
      const list = JSON.stringify(ids);
      const gone = `(SELECT m.id FROM course_media m WHERE m.deleted_at IS NOT NULL
        AND m.id IN (SELECT value FROM json_each(?1)))`;
      await db.batch([
        db
          .prepare(`DELETE FROM course_media_tracks WHERE media_id IN ${gone}`)
          .bind(list),
        db.prepare(`DELETE FROM course_media WHERE id IN ${gone}`).bind(list),
      ]);
    },
  };
}
export type MediaJobs = ReturnType<typeof mediaJobs>;
