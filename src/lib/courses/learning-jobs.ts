/*
 * The learners' database for our own jobs: emails that are due, access to
 * ask Buildbase about again, counts after a publish, and what each page
 * plays. Over every seller, so never for a person's request; the one public
 * read is a certificate by its code.
 */
import type { D1Database } from '@cloudflare/workers-types';
import {
  type Certificate,
  CERTIFICATE_ROW,
  type CertificateDbRow,
  toIssued,
} from './learning-store.ts';
import { SEND_KINDS, type SendKind } from './words.ts';

/** A send that failed so often is given up; someone has to look. */
export const SEND_TRIES = 5;

export interface DueSend {
  enrolmentId: string;
  sellerId: string;
  siteId: string;
  courseId: string;
  kind: SendKind;
  about: string;
  dueAt: string;
  tries: number;
}

export function learningJobs(
  learning: D1Database,
  clock: () => Date = () => new Date()
) {
  const now = () => clock().toISOString();
  return {
    /**
     * Emails due now, the longest due first. Ask first for the kinds that
     * can't wait (access and money), then for the rest: one minute's
     * emails are few. The caller looks again whether each may still go.
     */
    async sendsDue({
      kinds = SEND_KINDS,
      limit = 50,
    }: { kinds?: readonly SendKind[]; limit?: number } = {}): Promise<
      DueSend[]
    > {
      const { results } = await learning
        .prepare(
          `SELECT s.enrolment_id AS enrolmentId, e.seller_id AS sellerId,
             e.site_id AS siteId, e.course_id AS courseId, s.kind, s.about,
             s.due_at AS dueAt, s.tries
           FROM course_sends s JOIN enrolments e ON e.id = s.enrolment_id
           WHERE s.sent_at IS NULL AND s.skipped_reason IS NULL
             AND s.due_at <= ?1 AND s.tries < ${SEND_TRIES}
             AND s.kind IN (SELECT value FROM json_each(?2))
           ORDER BY s.due_at LIMIT ?3`
        )
        .bind(now(), JSON.stringify(kinds), Math.min(limit, 200))
        .all<DueSend>();
      return results;
    },

    /**
     * Takes one before sending it, by moving its due time on. Two jobs at
     * once both see it; only the one answered true sends.
     */
    async claimSend(send: DueSend, tryAgainAt: string): Promise<boolean> {
      const { meta } = await learning
        .prepare(
          `UPDATE course_sends SET tries = tries + 1, due_at = ?5
           WHERE enrolment_id = ?1 AND kind = ?2 AND about = ?3 AND due_at = ?4
             AND sent_at IS NULL AND skipped_reason IS NULL`
        )
        .bind(send.enrolmentId, send.kind, send.about, send.dueAt, tryAgainAt)
        .run();
      return meta.changes > 0;
    },

    /** It went, or it won't go: `skipped` says why, in a word. */
    async settleSend(
      send: Pick<DueSend, 'enrolmentId' | 'kind' | 'about'>,
      skipped: string | null = null
    ): Promise<void> {
      await learning
        .prepare(
          `UPDATE course_sends SET
             sent_at = CASE WHEN ?4 IS NULL THEN ?5 END, skipped_reason = ?4
           WHERE enrolment_id = ?1 AND kind = ?2 AND about = ?3
             AND sent_at IS NULL`
        )
        .bind(
          send.enrolmentId,
          send.kind,
          send.about,
          skipped?.slice(0, 40) ?? null,
          now()
        )
        .run();
    },

    /** Access that ends between two moments: for the email a week before. */
    async accessEnding(
      from: string,
      to: string,
      limit = 500
    ): Promise<
      {
        accessId: string;
        learnerId: string;
        sellerId: string;
        courseId: string;
        runId: string;
        endsAt: string;
      }[]
    > {
      const { results } = await learning
        .prepare(
          `SELECT id AS accessId, learner_id AS learnerId, seller_id AS sellerId,
             course_id AS courseId, run_id AS runId, ends_at AS endsAt
           FROM course_access WHERE revoked_at IS NULL AND ends_at IS NOT NULL
             AND ends_at > ?1 AND ends_at <= ?2 ORDER BY ends_at LIMIT ?3`
        )
        .bind(from, to, limit)
        .all<{
          accessId: string;
          learnerId: string;
          sellerId: string;
          courseId: string;
          runId: string;
          endsAt: string;
        }>();
      return results;
    },

    /** Purchases Buildbase confirmed longest ago, before `before`. */
    async toRecheck(
      before: string,
      limit = 100
    ): Promise<
      {
        accessId: string;
        sourceId: string;
        orderId: string | null;
        sellerId: string;
        courseId: string;
        checkedAt: string;
      }[]
    > {
      const { results } = await learning
        .prepare(
          // The plus keeps SQLite on the index by checked_at.
          `SELECT id AS accessId, source_id AS sourceId, order_id AS orderId,
             seller_id AS sellerId, course_id AS courseId,
             checked_at AS checkedAt
           FROM course_access WHERE revoked_at IS NULL AND checked_at < ?1
             AND +source <> 'manual' ORDER BY checked_at LIMIT ?2`
        )
        .bind(before, limit)
        .all<{
          accessId: string;
          sourceId: string;
          orderId: string | null;
          sellerId: string;
          courseId: string;
          checkedAt: string;
        }>();
      return results;
    },

    /**
     * Passes whose count is from another release than the one live now, a
     * few hundred at a time, by id: `after` is the last one answered.
     */
    async notCounted(
      courseId: string,
      releaseId: string,
      after = '',
      limit = 500
    ): Promise<{ enrolmentId: string; sellerId: string; learnerId: string }[]> {
      const { results } = await learning
        .prepare(
          `SELECT id AS enrolmentId, seller_id AS sellerId, learner_id AS learnerId
           FROM enrolments WHERE course_id = ?1 AND id > ?3 AND is_current = 1
             AND first_opened_at IS NOT NULL AND counted_release_id IS NOT ?2
           ORDER BY id LIMIT ?4`
        )
        .bind(courseId, releaseId, after, limit)
        .all<{ enrolmentId: string; sellerId: string; learnerId: string }>();
      return results;
    },

    /** Clears who was playing before `before`. */
    async sweepPlaying(before: string): Promise<number> {
      const { meta } = await learning
        .prepare('DELETE FROM play_sessions WHERE seen_at < ?1')
        .bind(before)
        .run();
      return meta.changes;
    },

    /**
     * The certificate with a code, for its public page (readCertificateCode
     * first). The caller shows the name only when the learner said so.
     */
    async certificateByCode(code: string): Promise<Certificate | null> {
      const row = await learning
        .prepare(
          `SELECT ${CERTIFICATE_ROW} FROM certificates k WHERE k.code = ?1`
        )
        .bind(code)
        .first<CertificateDbRow>();
      return row && toIssued(row);
    },

    /** Adds seconds a page's learners watched in a month such as 2027-01. */
    async addPlayed(
      siteId: string,
      month: string,
      seconds: number
    ): Promise<void> {
      await learning
        .prepare(
          `INSERT INTO video_use_months (site_id, month, played_seconds, updated_at)
           VALUES (?1, ?2, ?3, ?4) ON CONFLICT (site_id, month) DO UPDATE SET
             played_seconds = played_seconds + excluded.played_seconds,
             updated_at = excluded.updated_at`
        )
        .bind(siteId, month, Math.max(0, Math.floor(seconds)), now())
        .run();
    },

    /** The most a page kept at the video's host in a month. */
    async setStored(
      siteId: string,
      month: string,
      seconds: number
    ): Promise<void> {
      await learning
        .prepare(
          `INSERT INTO video_use_months (site_id, month, stored_seconds, updated_at)
           VALUES (?1, ?2, ?3, ?4) ON CONFLICT (site_id, month) DO UPDATE SET
             stored_seconds = max(stored_seconds, excluded.stored_seconds),
             updated_at = excluded.updated_at`
        )
        .bind(siteId, month, Math.max(0, Math.floor(seconds)), now())
        .run();
    },

    async videoUse(
      siteId: string,
      month: string
    ): Promise<{
      storedSeconds: number;
      playedSeconds: number;
      warnedAt: string | null;
    }> {
      return (
        (await learning
          .prepare(
            `SELECT stored_seconds AS storedSeconds,
               played_seconds AS playedSeconds, warned_at AS warnedAt
             FROM video_use_months WHERE site_id = ?1 AND month = ?2`
          )
          .bind(siteId, month)
          .first<{
            storedSeconds: number;
            playedSeconds: number;
            warnedAt: string | null;
          }>()) ?? { storedSeconds: 0, playedSeconds: 0, warnedAt: null }
      );
    },

    /** Everything all pages together stored and played in a month. */
    async videoUseOfAll(
      month: string
    ): Promise<{ storedSeconds: number; playedSeconds: number }> {
      const row = await learning
        .prepare(
          `SELECT coalesce(sum(stored_seconds), 0) AS storedSeconds,
             coalesce(sum(played_seconds), 0) AS playedSeconds
           FROM video_use_months WHERE month = ?1`
        )
        .bind(month)
        .first<{ storedSeconds: number; playedSeconds: number }>();
      return row ?? { storedSeconds: 0, playedSeconds: 0 };
    },

    /** Takes the month's one warning: only the caller told true sends it. */
    async claimWarning(siteId: string, month: string): Promise<boolean> {
      const { meta } = await learning
        .prepare(
          `UPDATE video_use_months SET warned_at = ?3
           WHERE site_id = ?1 AND month = ?2 AND warned_at IS NULL`
        )
        .bind(siteId, month, now())
        .run();
      return meta.changes > 0;
    },
  };
}
export type LearningJobs = ReturnType<typeof learningJobs>;
