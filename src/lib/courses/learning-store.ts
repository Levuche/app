/*
 * What one seller's learners may open and have done (docs/COURSES.md): ways
 * in, passes through a course, lessons done, films watched, tries at a quiz,
 * certificates and the emails about them. Every read is held to the seller.
 * Who a learner is, is in ./learner-store.ts; our own jobs, which look over
 * every seller, are in ./learning-jobs.ts; forgetting one is ./erase.ts.
 *
 * Give it the learners' database as learningDb(env) answers it. Whether
 * something is open or done isn't decided here: ./access.ts and
 * ./progress.ts say so, from these rows (standingOf in ./standing.ts asks
 * them all at once).
 */
import type {
  D1Database,
  D1PreparedStatement,
} from '@cloudflare/workers-types';
import { endOfAccess, type Exception, type Way } from './access.ts';
import { newId } from './ids.ts';
import { learnerStore, toBits } from './learner-store.ts';
import type { DoneItems } from './progress.ts';
import { stoppedAsTaken } from './store-parts.ts';
import { lengthAfter } from './clocks.ts';
import {
  ACCESS_SOURCES,
  type AccessSource,
  type Answer,
  ATTEMPT_STATES,
  type AttemptState,
  type BlockMarks,
  BUILDBASE_HOLDS,
  type CertificateSnapshot,
  DONE_HOW,
  type DoneHow,
  type EventBy,
  type EventKind,
  type Feedback,
  HOLD_REASONS,
  type HoldReason,
  type Opens,
  readAnswer,
  readBlockMarks,
  readFeedback,
  readOpens,
  readSnapshot,
  readTerms,
  type RevokedReason,
  type SendKind,
  type Terms,
  toStored,
} from './words.ts';
import { joinBits, secondsIn } from './watched.ts';

/** Films one learner may play at once; the oldest stops. */
export const PLAYING_MAX = 2;
/** A player that hasn't said anything for so long isn't playing any more. */
export const PLAYING_SECONDS = 60;
/** Tries at saving a film's bits while another device saves too. */
const SAVES = 5;
/** Before any real time: a row Buildbase hasn't been asked about yet. */
const NEVER = '0000-01-01T00:00:00.000Z';

/** Where a course is, for each row that names it. */
export interface Place {
  siteId: string;
  courseId: string;
  runId: string;
}

/** What Buildbase says of one grant, read again just now. */
export interface GrantRead extends Place {
  source: Extract<AccessSource, 'order' | 'free'> | AccessSource;
  /** Buildbase's grant. */
  sourceId: string;
  orderId: string | null;
  offerId: string | null;
  termsRev: number | null;
  /** As sold: proof, and how long it lasts. A price's own length is in it. */
  opens: Opens;
  terms: Terms;
  /** Buildbase's time of the purchase. */
  boughtAt: string;
  /** Buildbase's own end, where the grant has one; else the terms say. */
  endsAt?: string | null;
  revoked: RevokedReason | null;
  /** A part of a plan is late. */
  late: boolean;
  /** The buyer's bank is asking for the money back. */
  dispute: boolean;
  /** When this read BEGAN: a slow one can't undo a newer one. */
  readAt: string;
  /** The course's, for lengths of access. */
  timezone: string;
}

/** A way in, with everything the pages and screens show of it. */
export interface AccessRow extends Way {
  learnerId: string;
  courseId: string;
  runId: string;
  sourceId: string;
  orderId: string | null;
  termsRev: number | null;
  opens: Opens;
  terms: Terms & { readable: boolean };
  givenBy: string | null;
  note: string | null;
  checkedAt: string;
  createdAt: string;
}

export interface Enrolment {
  id: string;
  siteId: string;
  courseId: string;
  runId: string;
  learnerId: string;
  passNo: number;
  isCurrent: boolean;
  /** Their own day 0. */
  clockAt: string;
  finishBy: string | null;
  firstOpenedAt: string | null;
  lastActiveAt: string | null;
  lastItemId: string | null;
  requiredCount: number;
  doneCount: number;
  /** Another release live now: count again. */
  countedReleaseId: string | null;
  finishedAt: string | null;
  finishedReleaseId: string | null;
  mergedInto: string | null;
  createdAt: string;
}

export interface ItemProgress {
  itemId: string;
  versionId: string | null;
  firstOpenedAt: string;
  activeSeconds: number;
  marks: BlockMarks;
  doneAt: string | null;
  doneVersionId: string | null;
  doneHow: DoneHow | null;
  passed: boolean | null;
  /** 0 to 10000. */
  bestScoreBp: number | null;
}
export interface FilmProgress {
  itemId: string;
  mediaId: string;
  /** Where to go on. */
  position: number;
  watchedSeconds: number;
  bits: Uint8Array;
  updatedAt: string;
}

/** One player that is open, or was. */
export interface PlaySession {
  id: string;
  enrolmentId: string;
  itemId: string;
  mediaId: string;
  startedAt: string;
  /** When it last said anything. */
  seenAt: string;
  endedReason: string | null;
}

export interface ExceptionRow extends Exception {
  id: string;
  reason: string | null;
  madeBy: string;
  createdAt: string;
}

export interface Attempt {
  id: string;
  enrolmentId: string;
  courseId: string;
  itemId: string;
  versionId: string;
  tryNo: number;
  state: AttemptState;
  startedAt: string;
  sentAt: string | null;
  gradedAt: string | null;
  points: number | null;
  pointsMax: number | null;
  passMarkBp: number | null;
  scoreBp: number | null;
  passed: boolean | null;
  gradedBy: string | null;
  feedback: Feedback | null;
}
export interface AnswerRow {
  questionId: string;
  answer: Answer | null;
  isRight: boolean | null;
  points: number | null;
  pointsMax: number | null;
  comment: string | null;
}
/** One answer's mark. */
export interface Mark {
  questionId: string;
  /** Null: a person hasn't looked yet. */
  isRight: boolean | null;
  points: number | null;
  pointsMax: number;
  comment?: string | null;
}
/** A whole try's result. */
export interface Score {
  points: number;
  pointsMax: number;
  passMarkBp: number | null;
  scoreBp: number;
  passed: boolean | null;
}

export interface Certificate {
  id: string;
  code: string;
  enrolmentId: string;
  certificateId: string;
  courseId: string;
  releaseId: string;
  /** Sealed: openName in ./keys.ts reads it. Null once erased. */
  nameSealed: string | null;
  namePublic: boolean;
  snapshot: CertificateSnapshot | null;
  issuedAt: string;
  endedAt: string | null;
  endedReason: string | null;
}

export interface EventInput {
  enrolmentId?: string | null;
  accessId?: string | null;
  itemId?: string | null;
  kind: EventKind;
  byKind: EventBy;
  /** A Buildbase user's id, never a name. */
  byId?: string | null;
  /** Shown to the team. The form says: no names here. */
  reason?: string | null;
  data?: object | null;
  device?: string | null;
}
export interface LearningEvent extends EventInput {
  id: string;
  happenedAt: string;
}

/** The last row of a page of a list: its time, then its id for a tie. */
export interface After {
  at: string;
  id: string;
}

/** Who did something, for the record. */
export interface By {
  kind: EventBy;
  id?: string | null;
}

const ENROLMENT_COLUMNS = `e.id, e.site_id AS siteId, e.course_id AS courseId,
  e.run_id AS runId, e.learner_id AS learnerId, e.pass_no AS passNo,
  e.is_current AS isCurrent, e.clock_at AS clockAt, e.finish_by AS finishBy,
  e.first_opened_at AS firstOpenedAt, e.last_active_at AS lastActiveAt,
  e.last_item_id AS lastItemId, e.required_count AS requiredCount,
  e.done_count AS doneCount, e.counted_release_id AS countedReleaseId,
  e.finished_at AS finishedAt, e.finished_release_id AS finishedReleaseId,
  e.merged_into AS mergedInto, e.created_at AS createdAt`;
type EnrolmentRow = Omit<Enrolment, 'isCurrent'> & { isCurrent: 0 | 1 };
const toEnrolment = (row: EnrolmentRow): Enrolment => ({
  ...row,
  isCurrent: row.isCurrent === 1,
});

const ATTEMPT_COLUMNS = `a.id, a.enrolment_id AS enrolmentId,
  a.course_id AS courseId, a.item_id AS itemId, a.version_id AS versionId,
  a.try_no AS tryNo, a.state, a.started_at AS startedAt, a.sent_at AS sentAt,
  a.graded_at AS gradedAt, a.points, a.points_max AS pointsMax,
  a.pass_mark_bp AS passMarkBp, a.score_bp AS scoreBp, a.passed,
  a.graded_by AS gradedBy, a.feedback_json AS feedback`;
type AttemptRow = Omit<Attempt, 'state' | 'passed' | 'feedback'> & {
  state: string;
  passed: 0 | 1 | null;
  feedback: string | null;
};
const yesNo = (value: 0 | 1 | null) => (value === null ? null : value === 1);
const bit = (value: boolean | null | undefined) =>
  value === null || value === undefined ? null : value ? 1 : 0;
const toAttempt = (row: AttemptRow): Attempt => ({
  ...row,
  // A state this code doesn't know can't be written to again.
  state: (ATTEMPT_STATES as readonly string[]).includes(row.state)
    ? (row.state as AttemptState)
    : 'abandoned',
  passed: yesNo(row.passed),
  feedback: readFeedback(row.feedback),
});

export const CERTIFICATE_ROW = `k.id, k.code, k.enrolment_id AS enrolmentId,
  k.certificate_id AS certificateId, k.course_id AS courseId,
  k.release_id AS releaseId, k.name_sealed AS nameSealed,
  k.name_public AS namePublic, k.snapshot_json AS snapshot,
  k.issued_at AS issuedAt, k.ended_at AS endedAt, k.ended_reason AS endedReason`;
export type CertificateDbRow = Omit<Certificate, 'namePublic' | 'snapshot'> & {
  namePublic: 0 | 1;
  snapshot: string;
};
export const toIssued = (row: CertificateDbRow): Certificate => ({
  ...row,
  namePublic: row.namePublic === 1,
  snapshot: readSnapshot(row.snapshot),
});

/** What progress.ts asks for, from the rows. */
export const doneItems = (
  progress: ReadonlyMap<string, ItemProgress>
): DoneItems =>
  new Map(
    [...progress].map(([id, one]) => [
      id,
      { done: one.doneAt !== null, passed: one.passed },
    ])
  );

export function learningStore(
  learning: D1Database,
  { sellerId }: { sellerId: string },
  clock: () => Date = () => new Date()
) {
  const now = () => clock().toISOString();
  /** Their pass, for every statement that takes a pass's id as `?1`. */
  const MINE = 'SELECT 1 FROM enrolments WHERE id = ?1 AND seller_id = ?2';

  const event = (input: EventInput): D1PreparedStatement =>
    learning
      .prepare(
        `INSERT INTO learning_events (id, enrolment_id, access_id, item_id, kind,
           by_kind, by_id, reason, data_json, device_label, happened_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`
      )
      .bind(
        newId(),
        input.enrolmentId ?? null,
        input.accessId ?? null,
        input.itemId ?? null,
        input.kind,
        input.byKind,
        input.byId ?? null,
        input.reason?.slice(0, 300) ?? null,
        input.data ? toStored(input.data) : null,
        input.device?.slice(0, 100) ?? null,
        now()
      );
  /** The same, only when the statement before it changed a row. */
  const eventIfChanged = (input: EventInput): D1PreparedStatement =>
    learning
      .prepare(
        `INSERT INTO learning_events (id, enrolment_id, access_id, item_id, kind,
           by_kind, by_id, reason, happened_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE changes() > 0`
      )
      .bind(
        newId(),
        input.enrolmentId ?? null,
        input.accessId ?? null,
        input.itemId ?? null,
        input.kind,
        input.byKind,
        input.byId ?? null,
        input.reason?.slice(0, 300) ?? null,
        now()
      );

  /** Every way in for which `where` holds, with its holds and its programme's. */
  async function accessRows(
    where: string,
    ...values: string[]
  ): Promise<AccessRow[]> {
    const { results } = await learning
      .prepare(
        `SELECT a.id, a.learner_id AS learnerId, a.course_id AS courseId,
           a.run_id AS runId, a.source, a.source_id AS sourceId,
           a.order_id AS orderId, a.offer_id AS offerId,
           a.terms_rev AS termsRev, a.opens_json AS opens,
           a.terms_json AS terms, a.starts_at AS startsAt,
           a.ends_at AS endsAt, a.revoked_at AS revokedAt,
           a.revoked_reason AS revokedReason, a.given_by AS givenBy, a.note,
           a.checked_at AS checkedAt, a.created_at AS createdAt,
           up.id AS upId, up.revoked_at AS upRevokedAt,
           up.revoked_reason AS upRevokedReason, up.ends_at AS upEndsAt,
           (SELECT json_group_array(json_object('reason', h.reason, 'from', h.from_at))
             FROM access_holds h
             WHERE h.access_id IN (a.id, up.id) AND h.to_at IS NULL) AS holds
         FROM course_access a
         LEFT JOIN course_access up ON a.source = 'programme'
           AND up.id = a.source_id AND up.seller_id = a.seller_id
         WHERE a.seller_id = ?1 AND ${where}
         ORDER BY a.starts_at, a.id`
      )
      .bind(sellerId, ...values)
      .all<
        Omit<AccessRow, 'source' | 'opens' | 'terms' | 'access' | 'holds'> & {
          source: string;
          opens: string;
          terms: string;
          holds: string;
          upId: string | null;
          upRevokedAt: string | null;
          upRevokedReason: string | null;
          upEndsAt: string | null;
        }
      >();
    return results.map(
      ({ upId, upRevokedAt, upRevokedReason, upEndsAt, ...row }) => {
        const terms = readTerms(row.terms);
        const programme = row.source === 'programme';
        return {
          ...row,
          source:
            Object.hasOwn(ACCESS_SOURCES, row.source) && (!programme || upId)
              ? (row.source as AccessSource)
              : 'unknown',
          opens: readOpens(row.opens),
          terms,
          access: terms.access,
          // A step of a programme counts only while the programme does.
          // Read here on each entry, so no refund has to be copied down.
          revokedAt: row.revokedAt ?? upRevokedAt,
          revokedReason: row.revokedAt ? row.revokedReason : upRevokedReason,
          endsAt:
            row.endsAt && upEndsAt
              ? row.endsAt < upEndsAt
                ? row.endsAt
                : upEndsAt
              : (row.endsAt ?? upEndsAt),
          holds: (
            JSON.parse(row.holds) as { reason: string; from: string }[]
          ).map(({ reason, from }) => ({
            reason: (HOLD_REASONS as readonly string[]).includes(reason)
              ? (reason as HoldReason)
              : ('unknown' as const),
            from,
          })),
        };
      }
    );
  }
  const access = async (accessId: string): Promise<AccessRow | null> =>
    (await accessRows('a.id = ?2', accessId))[0] ?? null;

  /** A pass for whoever holds this way in, unless they have one there. */
  const enrolHolder = (
    where: string,
    values: string[],
    finishBy: string | null = null
  ) =>
    learning
      .prepare(
        `INSERT INTO enrolments (id, site_id, seller_id, course_id, run_id,
           learner_id, pass_no, clock_at, finish_by, created_at)
         SELECT ?1, a.site_id, a.seller_id, a.course_id, a.run_id, a.learner_id,
           1 + coalesce((SELECT max(e.pass_no) FROM enrolments e
             WHERE e.run_id = a.run_id AND e.learner_id = a.learner_id), 0),
           a.starts_at, ?2, ?3
         FROM course_access a WHERE ${where}
           AND NOT EXISTS (SELECT 1 FROM enrolments e
             WHERE e.run_id = a.run_id AND e.learner_id = a.learner_id
               AND e.is_current = 1)`
      )
      .bind(newId(), finishBy, now(), ...values);

  async function enrolment(id: string): Promise<Enrolment | null> {
    const row = await learning
      .prepare(
        `SELECT ${ENROLMENT_COLUMNS} FROM enrolments e
         WHERE e.id = ?1 AND e.seller_id = ?2`
      )
      .bind(id, sellerId)
      .first<EnrolmentRow>();
    return row && toEnrolment(row);
  }

  async function attempt(id: string): Promise<Attempt | null> {
    const row = await learning
      .prepare(
        `SELECT ${ATTEMPT_COLUMNS} FROM attempts a
         JOIN enrolments e ON e.id = a.enrolment_id
         WHERE a.id = ?1 AND e.seller_id = ?2`
      )
      .bind(id, sellerId)
      .first<AttemptRow>();
    return row && toAttempt(row);
  }

  /** Every try at one lesson, the first one first. */
  async function attempts(
    enrolmentId: string,
    itemId: string
  ): Promise<Attempt[]> {
    const { results } = await learning
      .prepare(
        `SELECT ${ATTEMPT_COLUMNS} FROM attempts a
         WHERE a.enrolment_id = ?1 AND a.item_id = ?3 AND EXISTS (${MINE})
         ORDER BY a.try_no`
      )
      .bind(enrolmentId, sellerId, itemId)
      .all<AttemptRow>();
    return results.map(toAttempt);
  }

  const markAnswers = (attemptId: string, marks: readonly Mark[]) =>
    learning
      .prepare(
        // An unanswered question has no row yet, and still has a mark.
        `INSERT INTO attempt_answers (attempt_id, question_id, is_right, points,
           points_max, comment, updated_at)
         SELECT ?1, value ->> 'questionId', value ->> 'isRight',
           value ->> 'points', value ->> 'pointsMax', value ->> 'comment', ?3
         FROM json_each(?2) WHERE changes() > 0
         ON CONFLICT (attempt_id, question_id) DO UPDATE SET
           is_right = excluded.is_right, points = excluded.points,
           points_max = excluded.points_max, comment = excluded.comment,
           updated_at = excluded.updated_at`
      )
      .bind(
        attemptId,
        JSON.stringify(
          marks.map((one) => ({ ...one, isRight: bit(one.isRight) }))
        ),
        now()
      );

  return {
    ...learnerStore(learning, sellerId, clock),

    /* -------------------------------------------------- ways in */

    access,

    /** Every way in one learner has to a course's group, closed ones too. */
    ways: (
      learnerId: string,
      courseId: string,
      runId: string
    ): Promise<AccessRow[]> =>
      accessRows(
        'a.learner_id = ?2 AND a.course_id = ?3 AND a.run_id = ?4',
        learnerId,
        courseId,
        runId
      ),

    /** Every way in one learner has, to any course of this seller. */
    allWays: (learnerId: string): Promise<AccessRow[]> =>
      accessRows('a.learner_id = ?2', learnerId),

    /** The ways in one order gave. */
    waysOfOrder: (orderId: string): Promise<AccessRow[]> =>
      accessRows('a.order_id = ?2', orderId),

    /**
     * Writes what Buildbase says of a grant. Called for any message about
     * it, and by the list we go through, always after reading it again: the
     * message's own words are never used. `learnerId` is only for a grant
     * that has no row yet; one that moved to another person stays theirs.
     * `older`: something newer was written already, and nothing changed.
     */
    async writeGrant(
      grant: GrantRead,
      learnerId: string
    ): Promise<{ accessId: string; result: 'written' | 'older' }> {
      const { terms, boughtAt, timezone, readAt } = grant;
      const endsAt =
        grant.endsAt ??
        // A length that can't be read stays unset; access.ts shuts it.
        endOfAccess(terms.access, boughtAt, null, timezone) ??
        null;
      const finishBy =
        terms.finish_by?.from === 'bought'
          ? lengthAfter(
              boughtAt,
              terms.finish_by.n,
              terms.finish_by.unit,
              timezone
            )
          : null;
      const row = 'source_id = ?1 AND course_id = ?2 AND seller_id = ?3';
      const key = [grant.sourceId, grant.courseId, sellerId];
      const newer = `SELECT id FROM course_access WHERE ${row} AND checked_at < ?4`;
      const holds = BUILDBASE_HOLDS.map((reason) =>
        (reason === 'late_payment' ? grant.late : grant.dispute)
          ? learning
              .prepare(
                `INSERT INTO access_holds (access_id, reason, from_at, made_by)
                 SELECT id, ?5, ?4, 'buildbase' FROM course_access
                 WHERE ${row} AND checked_at < ?4
                 ON CONFLICT DO NOTHING`
              )
              .bind(...key, readAt, reason)
          : learning
              .prepare(
                `UPDATE access_holds SET to_at = ?4
                 WHERE reason = ?5 AND to_at IS NULL AND access_id IN (${newer})`
              )
              .bind(...key, readAt, reason)
      );
      const results = await learning.batch<{ id: string }>([
        // One row for a grant, wherever it moved. Not confirmed yet: the
        // last statement does that, as for one that was there.
        learning
          .prepare(
            `INSERT INTO course_access (id, learner_id, site_id, seller_id,
               course_id, run_id, source, source_id, order_id, offer_id,
               terms_rev, opens_json, terms_json, starts_at, ends_at,
               checked_at, created_at)
             SELECT ?4, ?5, ?6, ?3, ?2, ?7, ?8, ?1, ?9, ?10, ?11, ?12, ?13, ?14,
               ?15, ?16, ?17
             WHERE NOT EXISTS (SELECT 1 FROM course_access WHERE ${row})`
          )
          .bind(
            ...key,
            newId(),
            learnerId,
            grant.siteId,
            grant.runId,
            grant.source,
            grant.orderId,
            grant.offerId,
            grant.termsRev,
            toStored(grant.opens),
            toStored(terms),
            boughtAt,
            endsAt,
            NEVER,
            now()
          ),
        enrolHolder(
          'a.source_id = ?4 AND a.course_id = ?5 AND a.seller_id = ?6',
          key,
          finishBy
        ),
        ...holds,
        learning
          .prepare(
            `UPDATE course_access SET checked_at = ?4,
               revoked_at = CASE WHEN ?5 IS NULL THEN NULL
                 ELSE coalesce(revoked_at, ?4) END,
               revoked_reason = ?5,
               ends_at = coalesce(?6, ends_at)
             WHERE ${row} AND checked_at < ?4 RETURNING id`
          )
          .bind(...key, readAt, grant.revoked, grant.endsAt ?? null),
      ]);
      const written = results.at(-1)!.results[0];
      if (written) return { accessId: written.id, result: 'written' };
      const old = await learning
        .prepare(`SELECT id FROM course_access WHERE ${row}`)
        .bind(...key)
        .first<{ id: string }>();
      return { accessId: old!.id, result: 'older' };
    },

    /**
     * Lets someone in by hand: to the whole course, or to a tier
     * (`offerId`) that was ever on sale. `note` must hold no name; the form
     * says so. Null: no such learner of this seller.
     */
    async letIn(
      learnerId: string,
      place: Place,
      given: {
        offerId?: string | null;
        opens?: Opens;
        endsAt?: string | null;
        note?: string | null;
        by: By;
      }
    ): Promise<string | null> {
      const id = newId();
      const at = now();
      const [made] = await learning.batch([
        learning
          .prepare(
            `INSERT INTO course_access (id, learner_id, site_id, seller_id,
               course_id, run_id, source, source_id, offer_id, opens_json,
               terms_json, starts_at, ends_at, given_by, note, checked_at, created_at)
             SELECT ?1, l.id, ?3, l.seller_id, ?5, ?6, 'manual', ?1, ?7, ?8,
               '{"v":1}', ?9, ?10, ?11, ?12, ?9, ?9
             FROM learners l WHERE l.id = ?2 AND l.seller_id = ?4
               AND l.merged_into IS NULL`
          )
          .bind(
            id,
            learnerId,
            place.siteId,
            sellerId,
            place.courseId,
            place.runId,
            given.offerId ?? null,
            toStored(
              given.opens ?? { t: 'all', items: [], schedule: 'follow' }
            ),
            at,
            given.endsAt ?? null,
            given.by.id ?? null,
            given.note?.trim().slice(0, 300) || null
          ),
        eventIfChanged({
          accessId: id,
          kind: 'access_given',
          byKind: given.by.kind,
          byId: given.by.id,
        }),
        enrolHolder('a.id = ?4', [id]),
      ]);
      return made.meta.changes ? id : null;
    },

    /** Another end for access given by hand; one that was sold stays. */
    async changeEnd(
      accessId: string,
      endsAt: string | null,
      by: By
    ): Promise<boolean> {
      const [changed] = await learning.batch([
        learning
          .prepare(
            `UPDATE course_access SET ends_at = ?3
             WHERE id = ?1 AND seller_id = ?2 AND source = 'manual'`
          )
          .bind(accessId, sellerId, endsAt),
        eventIfChanged({
          accessId,
          kind: 'access_given',
          byKind: by.kind,
          byId: by.id,
        }),
      ]);
      return changed.meta.changes > 0;
    },

    /**
     * Shuts one way in for now: the creator's or the team's own doing,
     * which nothing Buildbase says can undo. False when it's shut already.
     */
    async shutOut(
      accessId: string,
      reason: Extract<HoldReason, 'by_creator' | 'by_team'>,
      by: By,
      why: string | null = null
    ): Promise<boolean> {
      const [shut] = await learning.batch([
        learning
          .prepare(
            `INSERT INTO access_holds (access_id, reason, from_at, made_by)
             SELECT id, ?3, ?4, ?5 FROM course_access
             WHERE id = ?1 AND seller_id = ?2 ON CONFLICT DO NOTHING`
          )
          .bind(accessId, sellerId, reason, now(), by.id ?? null),
        eventIfChanged({
          accessId,
          kind: 'shut_out',
          byKind: by.kind,
          byId: by.id,
          reason: why,
        }),
      ]);
      return shut.meta.changes > 0;
    },

    /** Ends that hold. Others on the same way in go on. */
    async letBackIn(
      accessId: string,
      reason: Extract<HoldReason, 'by_creator' | 'by_team'>,
      by: By
    ): Promise<boolean> {
      const [ended] = await learning.batch([
        learning
          .prepare(
            `UPDATE access_holds SET to_at = ?4
             WHERE access_id = ?1 AND reason = ?3 AND to_at IS NULL
               AND EXISTS (SELECT 1 FROM course_access
                 WHERE id = ?1 AND seller_id = ?2)`
          )
          .bind(accessId, sellerId, reason, now()),
        eventIfChanged({
          accessId,
          kind: 'let_back_in',
          byKind: by.kind,
          byId: by.id,
        }),
      ]);
      return ended.meta.changes > 0;
    },

    /**
     * Gives a way in to another learner: a gift is claimed. The row moves,
     * so one purchase never opens for two, and is a gift from now on:
     * erasing its giver must not erase the one who learns.
     */
    async moveAccess(
      accessId: string,
      toLearner: string,
      by: By
    ): Promise<boolean> {
      const [moved] = await learning.batch([
        learning
          .prepare(
            `UPDATE course_access SET learner_id = ?3, source = 'gift'
             WHERE id = ?1 AND seller_id = ?2 AND learner_id <> ?3
               AND EXISTS (SELECT 1 FROM learners
                 WHERE id = ?3 AND seller_id = ?2 AND merged_into IS NULL)`
          )
          .bind(accessId, sellerId, toLearner),
        eventIfChanged({
          accessId,
          kind: 'access_moved',
          byKind: by.kind,
          byId: by.id,
        }),
        enrolHolder('a.id = ?4', [accessId]),
      ]);
      return moved.meta.changes > 0;
    },

    /** Whether anyone may enter a course now: then it can't be removed. */
    async anyoneIn(courseId: string): Promise<boolean> {
      const row = await learning
        .prepare(
          `SELECT 1 AS yes FROM course_access a
           WHERE a.course_id = ?1 AND a.seller_id = ?2 AND a.revoked_at IS NULL
             AND (a.ends_at IS NULL OR a.ends_at > ?3) LIMIT 1`
        )
        .bind(courseId, sellerId, now())
        .first();
      return row !== null;
    },

    /**
     * People in a group now, each once however they came: for its places.
     * Counted from access that is valid, so a refund frees a place.
     */
    async peopleIn(courseId: string, runId: string): Promise<number> {
      return (
        (await learning
          .prepare(
            `SELECT count(DISTINCT a.learner_id) AS n FROM course_access a
             WHERE a.course_id = ?1 AND a.run_id = ?2 AND a.seller_id = ?3
               AND a.revoked_at IS NULL
               AND (a.ends_at IS NULL OR a.ends_at > ?4)`
          )
          .bind(courseId, runId, sellerId, now())
          .first<number>('n')) ?? 0
      );
    },

    /* -------------------------------------------- one pass through */

    enrolment,

    /** A learner's pass in a group, as it is now. */
    async currentPass(
      learnerId: string,
      runId: string
    ): Promise<Enrolment | null> {
      const row = await learning
        .prepare(
          `SELECT ${ENROLMENT_COLUMNS} FROM enrolments e
           WHERE e.learner_id = ?1 AND e.run_id = ?2 AND e.seller_id = ?3
             AND e.is_current = 1`
        )
        .bind(learnerId, runId, sellerId)
        .first<EnrolmentRow>();
      return row && toEnrolment(row);
    },

    /** Every pass of one learner, the latest first. */
    async passes(learnerId: string): Promise<Enrolment[]> {
      const { results } = await learning
        .prepare(
          `SELECT ${ENROLMENT_COLUMNS} FROM enrolments e
           WHERE e.learner_id = ?1 AND e.seller_id = ?2
           ORDER BY coalesce(e.last_active_at, e.created_at) DESC, e.id`
        )
        .bind(learnerId, sellerId)
        .all<EnrolmentRow>();
      return results.map(toEnrolment);
    },

    /**
     * Someone who may enter came in. The first time, their own clocks start
     * and access that counts from then gets its end, in one step.
     */
    async enter(
      enrolmentId: string,
      timezone: string
    ): Promise<Enrolment | null> {
      const mine = await enrolment(enrolmentId);
      if (!mine) return null;
      const at = now();
      const first = mine.firstOpenedAt ?? at;
      const rows = await accessRows(
        'a.learner_id = ?2 AND a.course_id = ?3 AND a.run_id = ?4',
        mine.learnerId,
        mine.courseId,
        mine.runId
      );
      const waiting = rows.filter(
        (row) =>
          row.endsAt === null && row.access?.t === 'length_from_first_open'
      );
      const finish = rows.find(
        (row) => row.terms.finish_by?.from === 'first_opened'
      )?.terms.finish_by;
      await learning.batch([
        learning
          .prepare(
            `UPDATE enrolments SET last_active_at = ?2,
               finish_by = coalesce(finish_by, ?3) WHERE id = ?1`
          )
          .bind(
            enrolmentId,
            at,
            finish ? lengthAfter(first, finish.n, finish.unit, timezone) : null
          ),
        learning
          .prepare(
            `UPDATE enrolments SET first_opened_at = ?2
             WHERE id = ?1 AND first_opened_at IS NULL`
          )
          .bind(enrolmentId, at),
        eventIfChanged({ enrolmentId, kind: 'entered', byKind: 'learner' }),
        ...waiting.map((row) =>
          learning
            .prepare(
              'UPDATE course_access SET ends_at = ?2 WHERE id = ?1 AND ends_at IS NULL'
            )
            .bind(
              row.id,
              endOfAccess(row.access, row.startsAt, first, timezone) ?? null
            )
        ),
      ]);
      return enrolment(enrolmentId);
    },

    /**
     * Starts the course again from nothing: a new pass, now the one that
     * counts. The old one and its certificate stay. Null: no such pass, or
     * it isn't the current one.
     */
    async startAgain(enrolmentId: string, by: By): Promise<string | null> {
      const id = newId();
      const results = await learning.batch([
        learning
          .prepare(
            `UPDATE enrolments SET is_current = 0
             WHERE id = ?1 AND seller_id = ?2 AND is_current = 1`
          )
          .bind(enrolmentId, sellerId),
        learning
          .prepare(
            `INSERT INTO enrolments (id, site_id, seller_id, course_id, run_id,
               learner_id, pass_no, clock_at, created_at)
             SELECT ?2, site_id, seller_id, course_id, run_id, learner_id,
               1 + (SELECT max(o.pass_no) FROM enrolments o
                 WHERE o.run_id = e.run_id AND o.learner_id = e.learner_id),
               ?3, ?3 FROM enrolments e WHERE e.id = ?1 AND changes() > 0`
          )
          .bind(enrolmentId, id, now()),
        eventIfChanged({
          enrolmentId: id,
          kind: 'reset',
          byKind: by.kind,
          byId: by.id,
        }),
      ]);
      return results[1].meta.changes ? id : null;
    },

    /**
     * Keeps a count worked out by countOf. A day of finishing, once there,
     * is never taken away. True when this count finished the course.
     */
    async writeCount(
      enrolmentId: string,
      count: {
        releaseId: string;
        required: number;
        done: number;
        finished: boolean;
      }
    ): Promise<boolean> {
      const results = await learning.batch([
        learning
          .prepare(
            `UPDATE enrolments SET required_count = ?3, done_count = ?4,
               counted_release_id = ?5 WHERE id = ?1 AND seller_id = ?2`
          )
          .bind(
            enrolmentId,
            sellerId,
            count.required,
            count.done,
            count.releaseId
          ),
        ...(count.finished
          ? [
              learning
                .prepare(
                  `UPDATE enrolments SET finished_at = ?3, finished_release_id = ?4
                   WHERE id = ?1 AND seller_id = ?2 AND finished_at IS NULL`
                )
                .bind(enrolmentId, sellerId, now(), count.releaseId),
              eventIfChanged({
                enrolmentId,
                kind: 'finished',
                byKind: 'system',
              }),
            ]
          : []),
      ]);
      return count.finished && results[1].meta.changes > 0;
    },

    /* ----------------------------------------- one learner's own rules */

    async exceptions(enrolmentId: string): Promise<ExceptionRow[]> {
      const { results } = await learning
        .prepare(
          `SELECT id, item_id AS itemId, opens_at AS opensAt,
             extra_tries AS extraTries, waived, reason, made_by AS madeBy,
             created_at AS createdAt FROM course_exceptions
           WHERE enrolment_id = ?1 AND EXISTS (${MINE}) ORDER BY created_at, id`
        )
        .bind(enrolmentId, sellerId)
        .all<Omit<ExceptionRow, 'waived'> & { waived: 0 | 1 }>();
      return results.map((row) => ({ ...row, waived: row.waived === 1 }));
    },

    /**
     * Opens a lesson early for one learner, gives more tries, or says a
     * lesson needn't be done (`waived`), which marks it done. `itemId` null
     * is the whole course. Null when there is no such pass.
     */
    async addException(
      enrolmentId: string,
      input: {
        itemId: string | null;
        opensAt?: string | null;
        extraTries?: number | null;
        waived?: boolean;
        reason?: string | null;
        by: string;
      }
    ): Promise<string | null> {
      const id = newId();
      const at = now();
      const [made] = await learning.batch([
        learning
          .prepare(
            `INSERT INTO course_exceptions (id, enrolment_id, item_id, opens_at,
               extra_tries, waived, reason, made_by, created_at)
             SELECT ?3, ?1, ?4, ?5, ?6, ?7, ?8, ?9, ?10 WHERE EXISTS (${MINE})`
          )
          .bind(
            enrolmentId,
            sellerId,
            id,
            input.itemId,
            input.opensAt ?? null,
            input.extraTries ?? null,
            input.waived ? 1 : 0,
            input.reason?.trim().slice(0, 300) || null,
            input.by,
            at
          ),
        eventIfChanged({
          enrolmentId,
          itemId: input.itemId,
          kind: 'exception_added',
          byKind: 'creator',
          byId: input.by,
        }),
        ...(input.waived && input.itemId
          ? [
              learning
                .prepare(
                  `INSERT INTO item_progress (enrolment_id, item_id,
                     first_opened_at, done_at, done_how, updated_at)
                   SELECT ?1, ?3, ?4, ?4, 'waived', ?4 WHERE EXISTS (${MINE})
                   ON CONFLICT (enrolment_id, item_id) DO UPDATE SET
                     done_at = excluded.done_at, done_how = 'waived',
                     updated_at = excluded.updated_at
                   WHERE item_progress.done_at IS NULL`
                )
                .bind(enrolmentId, sellerId, input.itemId, at),
            ]
          : []),
      ]);
      return made.meta.changes ? id : null;
    },

    /** Takes one back. A lesson it marked as done isn't done any more. */
    async removeException(id: string, by: string): Promise<boolean> {
      const row = await learning
        .prepare(
          `SELECT x.enrolment_id AS enrolmentId, x.item_id AS itemId, x.waived
           FROM course_exceptions x JOIN enrolments e ON e.id = x.enrolment_id
           WHERE x.id = ?1 AND e.seller_id = ?2`
        )
        .bind(id, sellerId)
        .first<{ enrolmentId: string; itemId: string | null; waived: 0 | 1 }>();
      if (!row) return false;
      await learning.batch([
        learning
          .prepare('DELETE FROM course_exceptions WHERE id = ?1')
          .bind(id),
        eventIfChanged({
          enrolmentId: row.enrolmentId,
          itemId: row.itemId,
          kind: 'exception_removed',
          byKind: 'creator',
          byId: by,
        }),
        ...(row.waived && row.itemId
          ? [
              learning
                .prepare(
                  `UPDATE item_progress SET done_at = NULL, done_how = NULL,
                     updated_at = ?3
                   WHERE enrolment_id = ?1 AND item_id = ?2 AND done_how = 'waived'
                     AND NOT EXISTS (SELECT 1 FROM course_exceptions
                       WHERE enrolment_id = ?1 AND item_id = ?2 AND waived = 1)`
                )
                .bind(row.enrolmentId, row.itemId, now()),
            ]
          : []),
      ]);
      return true;
    },

    /* ----------------------------------------------- lessons done */

    /** By lesson. No entry: never opened. */
    async progress(enrolmentId: string): Promise<Map<string, ItemProgress>> {
      const { results } = await learning
        .prepare(
          `SELECT item_id AS itemId, version_id AS versionId,
             first_opened_at AS firstOpenedAt, active_seconds AS activeSeconds,
             blocks_json AS marks, done_at AS doneAt,
             done_version_id AS doneVersionId, done_how AS doneHow, passed,
             best_score_bp AS bestScoreBp
           FROM item_progress WHERE enrolment_id = ?1 AND EXISTS (${MINE})`
        )
        .bind(enrolmentId, sellerId)
        .all<
          Omit<ItemProgress, 'marks' | 'passed' | 'doneHow'> & {
            marks: string | null;
            passed: 0 | 1 | null;
            doneHow: string | null;
          }
        >();
      return new Map(
        results.map((row) => [
          row.itemId,
          {
            ...row,
            marks: readBlockMarks(row.marks),
            passed: yesNo(row.passed),
            doneHow: (DONE_HOW as readonly string[]).includes(row.doneHow ?? '')
              ? (row.doneHow as DoneHow)
              : null,
          },
        ])
      );
    },

    /** A lesson was opened. The caller asked itemOpen first. */
    async openItem(
      enrolmentId: string,
      itemId: string,
      versionId: string
    ): Promise<void> {
      const at = now();
      await learning.batch([
        learning
          .prepare(
            `INSERT INTO item_progress (enrolment_id, item_id, version_id,
               first_opened_at, updated_at)
             SELECT ?1, ?3, ?4, ?5, ?5 WHERE EXISTS (${MINE})
             ON CONFLICT DO NOTHING`
          )
          .bind(enrolmentId, sellerId, itemId, versionId, at),
        eventIfChanged({
          enrolmentId,
          itemId,
          kind: 'lesson_opened',
          byKind: 'learner',
        }),
        learning
          .prepare(
            `UPDATE item_progress SET version_id = ?4, updated_at = ?5
             WHERE enrolment_id = ?1 AND item_id = ?3 AND version_id IS NOT ?4
               AND EXISTS (${MINE})`
          )
          .bind(enrolmentId, sellerId, itemId, versionId, at),
        learning
          .prepare(
            `UPDATE enrolments SET last_active_at = ?3, last_item_id = ?4
             WHERE id = ?1 AND seller_id = ?2`
          )
          .bind(enrolmentId, sellerId, at, itemId),
      ]);
    },

    /** Real time spent in a lesson, as its page tells it now and then. */
    async addActive(
      enrolmentId: string,
      itemId: string,
      seconds: number
    ): Promise<void> {
      // More than ten minutes between two of its messages is a page left open.
      const spent = Math.min(600, Math.max(0, Math.floor(seconds)));
      if (!spent) return;
      await learning
        .prepare(
          `UPDATE item_progress SET active_seconds = active_seconds + ?4,
             updated_at = ?5
           WHERE enrolment_id = ?1 AND item_id = ?3 AND EXISTS (${MINE})`
        )
        .bind(enrolmentId, sellerId, itemId, spent, now())
        .run();
    },

    /** Ticks in a checklist and answers inside a lesson, one block's. */
    async saveMark(
      enrolmentId: string,
      itemId: string,
      blockId: string,
      mark: { ticks: string[] } | { answer: Answer }
    ): Promise<void> {
      const [part, value] =
        'ticks' in mark ? ['ticks', mark.ticks] : ['answers', mark.answer];
      // Only that one place in the JSON is written, so two devices with two
      // blocks don't undo each other. The key is quoted: an id has a dash.
      await learning
        .prepare(
          `UPDATE item_progress SET updated_at = ?6, blocks_json = json_set(
             json_set(coalesce(blocks_json, '{"v":1}'), '$.' || ?4,
               json(coalesce(json_extract(blocks_json, '$.' || ?4), '{}'))),
             '$.' || ?4 || '."' || ?5 || '"', json(?7))
           WHERE enrolment_id = ?1 AND item_id = ?3 AND EXISTS (${MINE})`
        )
        .bind(
          enrolmentId,
          sellerId,
          itemId,
          part,
          blockId,
          now(),
          JSON.stringify(value)
        )
        .run();
    },

    /**
     * Keeps that a lesson is done, passed, or both. The first day and the
     * best score stay. `how` null keeps a score without its being done.
     * True when it became done now.
     */
    async setDone(
      enrolmentId: string,
      itemId: string,
      input: {
        how: DoneHow | null;
        versionId: string | null;
        passed?: boolean | null;
        scoreBp?: number | null;
      }
    ): Promise<boolean> {
      const at = now();
      const [, done] = await learning.batch([
        learning
          .prepare(
            `INSERT INTO item_progress (enrolment_id, item_id, version_id,
               first_opened_at, passed, best_score_bp, updated_at)
             SELECT ?1, ?3, ?4, ?5, ?6, ?7, ?5 WHERE EXISTS (${MINE})
             ON CONFLICT (enrolment_id, item_id) DO UPDATE SET
               passed = max(coalesce(passed, excluded.passed),
                 coalesce(excluded.passed, passed)),
               best_score_bp = max(coalesce(best_score_bp, excluded.best_score_bp),
                 coalesce(excluded.best_score_bp, best_score_bp)),
               updated_at = excluded.updated_at`
          )
          .bind(
            enrolmentId,
            sellerId,
            itemId,
            input.versionId,
            at,
            bit(input.passed),
            input.scoreBp ?? null
          ),
        learning
          .prepare(
            `UPDATE item_progress SET done_at = ?4, done_how = ?5,
               done_version_id = ?6
             WHERE enrolment_id = ?1 AND item_id = ?3 AND done_at IS NULL
               AND ?5 IS NOT NULL AND EXISTS (${MINE})`
          )
          .bind(enrolmentId, sellerId, itemId, at, input.how, input.versionId),
        eventIfChanged({
          enrolmentId,
          itemId,
          kind: 'lesson_done',
          byKind: input.how === 'by_learner' ? 'learner' : 'system',
        }),
      ]);
      return done.meta.changes > 0;
    },

    /** Takes back "Mark as done". Only the learner's own; true when it did. */
    async clearDone(enrolmentId: string, itemId: string): Promise<boolean> {
      const [cleared] = await learning.batch([
        learning
          .prepare(
            `UPDATE item_progress SET done_at = NULL, done_how = NULL,
               done_version_id = NULL, updated_at = ?4
             WHERE enrolment_id = ?1 AND item_id = ?3 AND done_how = 'by_learner'
               AND EXISTS (${MINE})`
          )
          .bind(enrolmentId, sellerId, itemId, now()),
        eventIfChanged({
          enrolmentId,
          itemId,
          kind: 'lesson_undone',
          byKind: 'learner',
        }),
      ]);
      return cleared.meta.changes > 0;
    },

    /* ------------------------------------------------ films watched */

    /** What was watched, of one lesson or of the whole course. */
    async films(
      enrolmentId: string,
      itemId: string | null = null
    ): Promise<FilmProgress[]> {
      const { results } = await learning
        .prepare(
          `SELECT item_id AS itemId, media_id AS mediaId,
             position_seconds AS position, watched_seconds AS watchedSeconds,
             watched_blocks AS bits, updated_at AS updatedAt
           FROM play_progress WHERE enrolment_id = ?1
             AND (?3 IS NULL OR item_id = ?3) AND EXISTS (${MINE})`
        )
        .bind(enrolmentId, sellerId, itemId)
        .all<Omit<FilmProgress, 'bits'> & { bits: number[] | null }>();
      return results.map((row) => ({ ...row, bits: toBits(row.bits) }));
    },

    /**
     * Adds what was just watched. Read, put together, and written only if
     * nobody wrote meanwhile, else read again: a phone and a computer lose
     * nothing. Where to go on is the newer save's (`at`), not the last to
     * arrive. Answers the seconds watched so far.
     */
    async saveFilm(
      enrolmentId: string,
      film: { itemId: string; mediaId: string; seconds?: number | null },
      saw: { bits: Uint8Array; position: number; at?: string }
    ): Promise<number | null> {
      // A device whose clock is ahead must not stay the newest for days.
      const at = saw.at && saw.at < now() ? saw.at : now();
      for (let left = SAVES; left > 0; left--) {
        const was = await learning
          .prepare(
            `SELECT watched_blocks AS bits FROM play_progress
             WHERE enrolment_id = ?1 AND item_id = ?3 AND media_id = ?4
               AND EXISTS (${MINE})`
          )
          .bind(enrolmentId, sellerId, film.itemId, film.mediaId)
          .first<{ bits: number[] | null }>();
        const old = toBits(was?.bits ?? null);
        const bits = joinBits(old, saw.bits);
        const watched = secondsIn(bits, film.seconds);
        const { meta } = await learning
          .prepare(
            `INSERT INTO play_progress (enrolment_id, item_id, media_id,
               position_seconds, watched_seconds, watched_blocks, updated_at)
             SELECT ?1, ?3, ?4, ?5, ?6, ?7, ?8 WHERE EXISTS (${MINE})
             ON CONFLICT (enrolment_id, item_id, media_id) DO UPDATE SET
               watched_blocks = excluded.watched_blocks,
               watched_seconds = excluded.watched_seconds,
               position_seconds = CASE WHEN excluded.updated_at >= updated_at
                 THEN excluded.position_seconds ELSE position_seconds END,
               updated_at = max(updated_at, excluded.updated_at)
             WHERE watched_blocks IS ?9 AND ?10 = 1`
          )
          .bind(
            enrolmentId,
            sellerId,
            film.itemId,
            film.mediaId,
            Math.max(0, Math.floor(saw.position)),
            watched,
            bits,
            at,
            was?.bits ? old : null,
            was ? 1 : 0
          )
          .run();
        if (meta.changes) return watched;
        if (!was && !(await enrolment(enrolmentId))) return null;
      }
      throw new Error('What was watched could not be saved');
    },

    /**
     * A film starts. At most PLAYING_MAX at once in one pass: the oldest
     * stops, and its player hears so at its next `keepPlaying`.
     */
    async startPlaying(
      enrolmentId: string,
      film: { itemId: string; mediaId: string; device?: string | null }
    ): Promise<string | null> {
      const id = newId();
      const at = now();
      const [started] = await learning.batch([
        learning
          .prepare(
            `INSERT INTO play_sessions (id, enrolment_id, item_id, media_id,
               started_at, seen_at, device_label)
             SELECT ?3, ?1, ?4, ?5, ?6, ?6, ?7 WHERE EXISTS (${MINE})`
          )
          .bind(
            enrolmentId,
            sellerId,
            id,
            film.itemId,
            film.mediaId,
            at,
            film.device?.slice(0, 100) ?? null
          ),
        learning
          .prepare(
            `UPDATE play_sessions SET ended_reason = 'another_device'
             WHERE enrolment_id = ?1 AND ended_reason IS NULL AND id NOT IN (
               SELECT id FROM play_sessions
               WHERE enrolment_id = ?1 AND ended_reason IS NULL
                 AND seen_at > ?2 ORDER BY started_at DESC, rowid DESC
               LIMIT ${PLAYING_MAX})`
          )
          .bind(enrolmentId, liveSince(clock())),
      ]);
      return started.meta.changes ? id : null;
    },

    /**
     * The player says it's still playing. False: it must stop, since a
     * newer one took its place or it was away while others began.
     */
    async keepPlaying(sessionId: string): Promise<boolean> {
      const { meta } = await learning
        .prepare(
          `UPDATE play_sessions SET seen_at = ?2
           WHERE id = ?1 AND ended_reason IS NULL AND EXISTS (
             SELECT 1 FROM enrolments e WHERE e.id = play_sessions.enrolment_id
               AND e.seller_id = ?4)
             AND (seen_at > ?3 OR (SELECT count(*) FROM play_sessions o
               WHERE o.enrolment_id = play_sessions.enrolment_id
                 AND o.id <> play_sessions.id AND o.ended_reason IS NULL
                 AND o.seen_at > ?3) < ${PLAYING_MAX})`
        )
        .bind(sessionId, now(), liveSince(clock()), sellerId)
        .run();
      return meta.changes > 0;
    },

    async stopPlaying(sessionId: string, reason = 'ended'): Promise<void> {
      await learning
        .prepare(
          `UPDATE play_sessions SET ended_reason = ?2
           WHERE id = ?1 AND ended_reason IS NULL AND EXISTS (
             SELECT 1 FROM enrolments e WHERE e.id = play_sessions.enrolment_id
               AND e.seller_id = ?3)`
        )
        .bind(sessionId, reason, sellerId)
        .run();
    },

    /** A player's place, ended ones too, until the night clears it. */
    async playing(sessionId: string): Promise<PlaySession | null> {
      return learning
        .prepare(
          `SELECT p.id, p.enrolment_id AS enrolmentId, p.item_id AS itemId,
             p.media_id AS mediaId, p.started_at AS startedAt,
             p.seen_at AS seenAt, p.ended_reason AS endedReason
           FROM play_sessions p JOIN enrolments e ON e.id = p.enrolment_id
           WHERE p.id = ?1 AND e.seller_id = ?2`
        )
        .bind(sessionId, sellerId)
        .first<PlaySession>();
    },

    /**
     * What an ended player watched is counted up to now, so the same time
     * is never counted twice. Its place stays given away.
     */
    async countedToNow(sessionId: string): Promise<void> {
      await learning
        .prepare(
          `UPDATE play_sessions SET seen_at = ?2
           WHERE id = ?1 AND ended_reason IS NOT NULL AND EXISTS (
             SELECT 1 FROM enrolments e WHERE e.id = play_sessions.enrolment_id
               AND e.seller_id = ?3)`
        )
        .bind(sessionId, now(), sellerId)
        .run();
    },

    /** Whether this film was started in this pass since a moment. */
    async filmStartedSince(
      enrolmentId: string,
      film: { itemId: string; mediaId: string },
      since: string
    ): Promise<boolean> {
      const row = await learning
        .prepare(
          `SELECT 1 AS yes FROM play_sessions
           WHERE enrolment_id = ?1 AND item_id = ?3 AND media_id = ?4
             AND started_at >= ?5 AND EXISTS (${MINE}) LIMIT 1`
        )
        .bind(enrolmentId, sellerId, film.itemId, film.mediaId, since)
        .first();
      return row !== null;
    },

    /* ------------------------------------- quizzes and assignments */

    attempt,

    attempts,

    async answers(attemptId: string): Promise<AnswerRow[]> {
      const { results } = await learning
        .prepare(
          `SELECT w.question_id AS questionId, w.answer_json AS answer,
             w.is_right AS isRight, w.points, w.points_max AS pointsMax,
             w.comment
           FROM attempt_answers w JOIN attempts a ON a.id = w.attempt_id
           JOIN enrolments e ON e.id = a.enrolment_id
           WHERE w.attempt_id = ?1 AND e.seller_id = ?2`
        )
        .bind(attemptId, sellerId)
        .all<
          Omit<AnswerRow, 'answer' | 'isRight'> & {
            answer: string | null;
            isRight: 0 | 1 | null;
          }
        >();
      return results.map((row) => ({
        ...row,
        answer: readAnswer(row.answer),
        isRight: yesNo(row.isRight),
      }));
    },

    /**
     * Starts a try, or answers the one that's open: two devices get the
     * same one. `most` is every try allowed, extra ones too; null is no
     * limit. An abandoned try costs none.
     */
    async startAttempt(
      enrolmentId: string,
      input: { itemId: string; versionId: string; most: number | null }
    ): Promise<
      | { ok: true; attempt: Attempt }
      | { ok: false; reason: 'gone' | 'no-tries' }
    > {
      const open = async () =>
        (await attempts(enrolmentId, input.itemId)).find(
          (one) => one.state === 'open'
        );
      const already = await open();
      if (already) return { ok: true, attempt: already };
      const id = newId();
      try {
        const { meta } = await learning
          .prepare(
            `INSERT INTO attempts (id, enrolment_id, course_id, item_id,
               version_id, try_no, state, started_at)
             SELECT ?3, e.id, e.course_id, ?4, ?5,
               1 + coalesce((SELECT max(a.try_no) FROM attempts a
                 WHERE a.enrolment_id = e.id AND a.item_id = ?4), 0), 'open', ?6
             FROM enrolments e WHERE e.id = ?1 AND e.seller_id = ?2
               AND (?7 IS NULL OR ?7 > (SELECT count(*) FROM attempts a
                 WHERE a.enrolment_id = e.id AND a.item_id = ?4
                   AND a.state <> 'abandoned'))`
          )
          .bind(
            enrolmentId,
            sellerId,
            id,
            input.itemId,
            input.versionId,
            now(),
            input.most
          )
          .run();
        if (!meta.changes)
          return {
            ok: false,
            reason: (await enrolment(enrolmentId)) ? 'no-tries' : 'gone',
          };
        return { ok: true, attempt: (await attempt(id))! };
      } catch (error) {
        // The other device was a moment sooner.
        const theirs = stoppedAsTaken(error) && (await open());
        if (theirs) return { ok: true, attempt: theirs };
        throw error;
      }
    },

    /** Keeps one answer while the try is open; false once it was sent. */
    async saveAnswer(
      attemptId: string,
      questionId: string,
      answer: Answer | null
    ): Promise<boolean> {
      const { meta } = await learning
        .prepare(
          `INSERT INTO attempt_answers (attempt_id, question_id, answer_json, updated_at)
           SELECT a.id, ?3, ?4, ?5 FROM attempts a
           JOIN enrolments e ON e.id = a.enrolment_id
           WHERE a.id = ?1 AND e.seller_id = ?2 AND a.state = 'open'
           ON CONFLICT (attempt_id, question_id) DO UPDATE SET
             answer_json = excluded.answer_json, updated_at = excluded.updated_at`
        )
        .bind(
          attemptId,
          sellerId,
          questionId,
          answer === null ? null : JSON.stringify(answer),
          now()
        )
        .run();
      return meta.changes > 0;
    },

    /**
     * Sends a try, with the marks our server gave. `graded` when all are
     * known, `needs_review` when a person must look, `sent` when nobody
     * marks it. False when it was sent before (two presses).
     */
    async sendAttempt(
      attemptId: string,
      result: {
        state: Extract<AttemptState, 'graded' | 'needs_review' | 'sent'>;
        marks: readonly Mark[];
        score: Score | null;
      }
    ): Promise<boolean> {
      const mine = await attempt(attemptId);
      if (!mine) return false;
      const at = now();
      const { score } = result;
      const [sent] = await learning.batch([
        learning
          .prepare(
            `UPDATE attempts SET state = ?2, sent_at = ?3,
               graded_at = CASE WHEN ?2 = 'graded' THEN ?3 END, points = ?4,
               points_max = ?5, pass_mark_bp = ?6, score_bp = ?7, passed = ?8
             WHERE id = ?1 AND state = 'open'`
          )
          .bind(
            attemptId,
            result.state,
            at,
            score?.points ?? null,
            score?.pointsMax ?? null,
            score?.passMarkBp ?? null,
            score?.scoreBp ?? null,
            bit(score?.passed)
          ),
        eventIfChanged({
          enrolmentId: mine.enrolmentId,
          itemId: mine.itemId,
          kind: 'quiz_sent',
          byKind: 'learner',
        }),
        markAnswers(attemptId, result.marks),
      ]);
      return sent.meta.changes > 0;
    },

    /**
     * A person's marks and words on a try that was sent, or new ones in
     * place of theirs. False when it's still open or was given up.
     */
    async gradeAttempt(
      attemptId: string,
      result: {
        marks: readonly Mark[];
        score: Score | null;
        feedback: Feedback | null;
        by: string;
      }
    ): Promise<boolean> {
      const mine = await attempt(attemptId);
      if (!mine) return false;
      const { score } = result;
      const [graded] = await learning.batch([
        learning
          .prepare(
            `UPDATE attempts SET state = 'graded', graded_at = ?2, graded_by = ?3,
               feedback_json = ?4, points = ?5, points_max = ?6,
               pass_mark_bp = ?7, score_bp = ?8, passed = ?9
             WHERE id = ?1 AND state IN ('sent', 'needs_review', 'graded', 'sent_back')`
          )
          .bind(
            attemptId,
            now(),
            result.by,
            result.feedback && toStored(result.feedback),
            score?.points ?? null,
            score?.pointsMax ?? null,
            score?.passMarkBp ?? null,
            score?.scoreBp ?? null,
            bit(score?.passed)
          ),
        eventIfChanged({
          enrolmentId: mine.enrolmentId,
          itemId: mine.itemId,
          kind: 'work_graded',
          byKind: 'creator',
          byId: result.by,
        }),
        markAnswers(attemptId, result.marks),
      ]);
      return graded.meta.changes > 0;
    },

    /** Gives work back to do again, with words on why. */
    async sendBack(
      attemptId: string,
      feedback: Feedback,
      by: string
    ): Promise<boolean> {
      const mine = await attempt(attemptId);
      if (!mine) return false;
      const [back] = await learning.batch([
        learning
          .prepare(
            `UPDATE attempts SET state = 'sent_back', graded_at = ?2,
               graded_by = ?3, feedback_json = ?4
             WHERE id = ?1 AND state IN ('sent', 'needs_review')`
          )
          .bind(attemptId, now(), by, toStored(feedback)),
        eventIfChanged({
          enrolmentId: mine.enrolmentId,
          itemId: mine.itemId,
          kind: 'work_sent_back',
          byKind: 'creator',
          byId: by,
        }),
      ]);
      return back.meta.changes > 0;
    },

    /** Work a person must look at, the longest waiting (`sentAt`) first. */
    async waiting(
      courseId: string,
      { after, limit = 50 }: { after?: After; limit?: number } = {}
    ): Promise<(Attempt & { learnerId: string })[]> {
      const { results } = await learning
        .prepare(
          `SELECT ${ATTEMPT_COLUMNS}, e.learner_id AS learnerId
           FROM attempts a JOIN enrolments e ON e.id = a.enrolment_id
           WHERE a.course_id = ?1 AND a.state = 'needs_review'
             AND (a.sent_at, a.id) > (?3, ?4) AND e.seller_id = ?2
           ORDER BY a.sent_at, a.id LIMIT ?5`
        )
        .bind(
          courseId,
          sellerId,
          after?.at ?? '',
          after?.id ?? '',
          Math.min(limit, 200)
        )
        .all<AttemptRow & { learnerId: string }>();
      return results.map((row) => ({
        ...toAttempt(row),
        learnerId: row.learnerId,
      }));
    },

    /* -------------------------------------------------- certificates */

    /**
     * Gives a certificate, once for a pass and a kind. `id` is made by the
     * caller, who seals the name for it; `code` too. Someone whose joined
     * pass has one gets that one, not a second.
     */
    async issueCertificate(
      enrolmentId: string,
      input: {
        id: string;
        code: string;
        certificateId: string;
        releaseId: string;
        nameSealed: string | null;
        snapshot: CertificateSnapshot;
      }
    ): Promise<{ id: string; isNew: boolean } | null> {
      const [made] = await learning.batch([
        learning
          .prepare(
            `INSERT INTO certificates (id, code, enrolment_id, certificate_id,
               course_id, release_id, name_sealed, snapshot_json, issued_at)
             SELECT ?3, ?4, e.id, ?5, e.course_id, ?6, ?7, ?8, ?9
             FROM enrolments e WHERE e.id = ?1 AND e.seller_id = ?2
               AND NOT EXISTS (SELECT 1 FROM certificates k
                 JOIN enrolments o ON o.id = k.enrolment_id
                 WHERE o.learner_id = e.learner_id AND o.course_id = e.course_id
                   AND (o.id = e.id OR o.merged_into = e.id)
                   AND k.certificate_id = ?5 AND k.ended_at IS NULL)
             ON CONFLICT DO NOTHING`
          )
          .bind(
            enrolmentId,
            sellerId,
            input.id,
            input.code,
            input.certificateId,
            input.releaseId,
            input.nameSealed,
            toStored(input.snapshot),
            now()
          ),
        eventIfChanged({
          enrolmentId,
          kind: 'certificate_issued',
          byKind: 'system',
        }),
      ]);
      if (made.meta.changes) return { id: input.id, isNew: true };
      const had = await learning
        .prepare(
          `SELECT k.id FROM certificates k JOIN enrolments o
             ON o.id = k.enrolment_id
           WHERE (o.id = ?1 OR o.merged_into = ?1) AND o.seller_id = ?2
             AND k.certificate_id = ?3 AND k.ended_at IS NULL
           ORDER BY k.issued_at LIMIT 1`
        )
        .bind(enrolmentId, sellerId, input.certificateId)
        .first<{ id: string }>();
      return had && { id: had.id, isNew: false };
    },

    /** Every certificate of one learner, joined passes' too. */
    async certificatesOf(learnerId: string): Promise<Certificate[]> {
      const { results } = await learning
        .prepare(
          `SELECT ${CERTIFICATE_ROW} FROM enrolments e
           JOIN certificates k ON k.enrolment_id = e.id
           WHERE e.learner_id = ?1 AND e.seller_id = ?2
           ORDER BY k.issued_at DESC, k.id`
        )
        .bind(learnerId, sellerId)
        .all<CertificateDbRow>();
      return results.map(toIssued);
    },

    /** The name on it, as the learner typed it (sealed), and who sees it. */
    async nameCertificate(
      id: string,
      { sealed, isPublic }: { sealed: string | null; isPublic: boolean }
    ): Promise<boolean> {
      const { meta } = await learning
        .prepare(
          `UPDATE certificates SET name_sealed = ?3, name_public = ?4
           WHERE id = ?1 AND EXISTS (SELECT 1 FROM enrolments e
             WHERE e.id = certificates.enrolment_id AND e.seller_id = ?2)`
        )
        .bind(id, sellerId, sealed, isPublic ? 1 : 0)
        .run();
      return meta.changes > 0;
    },

    /** It counts no more: its check page says so, and since when. */
    async endCertificate(id: string, reason: string, by: By): Promise<boolean> {
      const row = await learning
        .prepare(
          `UPDATE certificates SET ended_at = ?3, ended_reason = ?4
           WHERE id = ?1 AND ended_at IS NULL AND EXISTS (
             SELECT 1 FROM enrolments e
             WHERE e.id = certificates.enrolment_id AND e.seller_id = ?2)
           RETURNING enrolment_id AS enrolmentId`
        )
        .bind(id, sellerId, now(), reason.slice(0, 100))
        .first<{ enrolmentId: string }>();
      if (!row) return false;
      await event({
        enrolmentId: row.enrolmentId,
        kind: 'certificate_ended',
        byKind: by.kind,
        byId: by.id,
        reason,
      }).run();
      return true;
    },

    /* ----------------------------------------------- emails about it */

    /**
     * Writes that an email is due, before it's sent. The same one, about
     * the same thing, is never written twice: false then.
     */
    async queueSend(
      enrolmentId: string,
      send: { kind: SendKind; about?: string; dueAt: string }
    ): Promise<boolean> {
      const { meta } = await learning
        .prepare(
          `INSERT INTO course_sends (enrolment_id, kind, about, due_at)
           SELECT ?1, ?3, ?4, ?5 WHERE EXISTS (${MINE}) ON CONFLICT DO NOTHING`
        )
        .bind(enrolmentId, sellerId, send.kind, send.about ?? '', send.dueAt)
        .run();
      return meta.changes > 0;
    },

    /** Emails still to come of some kind aren't wanted any more. */
    async skipSends(
      enrolmentId: string,
      kind: SendKind,
      reason: string
    ): Promise<void> {
      await learning
        .prepare(
          `UPDATE course_sends SET skipped_reason = ?4
           WHERE enrolment_id = ?1 AND kind = ?3 AND sent_at IS NULL
             AND skipped_reason IS NULL AND EXISTS (${MINE})`
        )
        .bind(enrolmentId, sellerId, kind, reason.slice(0, 40))
        .run();
    },

    /* --------------------------------------------- what happened */

    /**
     * Keeps a fact about a pass or a way in, or both. Never every few
     * seconds, never a name. False when it isn't one of this seller's.
     */
    async record(
      input: EventInput & ({ enrolmentId: string } | { accessId: string })
    ): Promise<boolean> {
      const theirs =
        (!input.enrolmentId || (await enrolment(input.enrolmentId))) &&
        (!input.accessId || (await access(input.accessId)));
      if (!theirs) return false;
      await event(input).run();
      return true;
    },

    /** What happened in one pass and to the ways in behind it, in order. */
    async events(enrolmentId: string, limit = 1000): Promise<LearningEvent[]> {
      const { results } = await learning
        .prepare(
          `SELECT v.id, v.enrolment_id AS enrolmentId, v.access_id AS accessId,
             v.item_id AS itemId, v.kind, v.by_kind AS byKind, v.by_id AS byId,
             v.reason, v.data_json AS data, v.device_label AS device,
             v.happened_at AS happenedAt
           FROM learning_events v WHERE v.id IN (
             SELECT x.id FROM learning_events x WHERE x.enrolment_id = ?1
             UNION
             SELECT x.id FROM learning_events x JOIN course_access a
               ON a.id = x.access_id JOIN enrolments e
               ON e.learner_id = a.learner_id AND e.course_id = a.course_id
                 AND e.run_id = a.run_id
             WHERE e.id = ?1) AND EXISTS (${MINE})
           ORDER BY v.happened_at, v.rowid LIMIT ?3`
        )
        .bind(enrolmentId, sellerId, limit)
        .all<Omit<LearningEvent, 'data'> & { data: string | null }>();
      return results.map((row) => ({
        ...row,
        data: row.data ? (JSON.parse(row.data) as object) : null,
      }));
    },

    /* -------------------------------------------- the creator's list */

    /**
     * People in a course whose access wasn't taken back: the last seen
     * (`lastActiveAt`) first, or, with `notStarted`, those who never came,
     * the longest waiting (`createdAt`) first.
     */
    async students(
      courseId: string,
      {
        notStarted = false,
        after,
        limit = 50,
      }: { notStarted?: boolean; after?: After; limit?: number } = {}
    ): Promise<Enrolment[]> {
      const at = notStarted ? 'e.created_at' : 'e.last_active_at';
      const way = notStarted ? '' : 'DESC';
      const { results } = await learning
        .prepare(
          `SELECT ${ENROLMENT_COLUMNS} FROM enrolments e
           WHERE e.course_id = ?1 AND e.seller_id = ?2 AND e.is_current = 1
             AND e.first_opened_at IS ${notStarted ? 'NULL' : 'NOT NULL'}
             ${after ? `AND (${at}, e.id) ${notStarted ? '>' : '<'} (?4, ?5)` : ''}
             AND EXISTS (SELECT 1 FROM course_access a
               WHERE a.learner_id = e.learner_id AND a.course_id = e.course_id
                 AND a.run_id = e.run_id AND a.revoked_at IS NULL)
           ORDER BY ${at} ${way}, e.id ${way} LIMIT ?3`
        )
        .bind(
          courseId,
          sellerId,
          Math.min(limit, 200),
          ...(after ? [after.at, after.id] : [])
        )
        .all<EnrolmentRow>();
      return results.map(toEnrolment);
    },
  };
}
export type LearningStore = ReturnType<typeof learningStore>;

const liveSince = (now: Date) =>
  new Date(now.getTime() - PLAYING_SECONDS * 1000).toISOString();
