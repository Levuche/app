/*
 * Where one learner stands in one course: may they come in, what is open,
 * what is done. The one place that puts the course (./course-reader.ts), the
 * learner's rows (./learning-store.ts) and the rules (./access.ts,
 * ./progress.ts) together, so a page, the player and a job never differ.
 */
import {
  type CourseOpen,
  courseOpen,
  courseShut,
  type ItemOpen,
  itemOpen,
  type Lookup,
  openedByHand,
} from './access.ts';
import { courseNow, heldBy, type LiveCourse } from './course-reader.ts';
import {
  doneItems,
  type AccessRow,
  type Enrolment,
  type ExceptionRow,
  type ItemProgress,
  type LearningStore,
} from './learning-store.ts';
import { holds, placesOf } from './opens.ts';
import { certificateDue, type Count, countOf } from './progress.ts';
import type { CertificateKind } from './sale-store.ts';
import { isWord, type Outline, RUN_MODES } from './words.ts';

export interface Standing {
  open: CourseOpen;
  /** Every way in they have, closed ones too. */
  ways: AccessRow[];
  /** Null before their first purchase was written, or with no way in. */
  enrolment: Enrolment | null;
  /** Null when the course can't be opened: then nothing of it is sent. */
  inside: Inside | null;
}
export interface Inside {
  releaseId: string;
  outline: Outline;
  progress: Map<string, ItemProgress>;
  exceptions: ExceptionRow[];
  /** What access.ts asks for: outlineOpen(lookup), nextOpening(lookup). */
  lookup: Lookup;
  count: Count;
  itemOpen(itemId: string): ItemOpen;
  /** The kinds of certificate they've earned and whose tier gives them. */
  due: CertificateKind[];
}

/**
 * Reads where a learner stands, and writes nothing: `enter` and `recount`
 * do. `store` is the course's seller's.
 */
export async function standingOf(
  store: LearningStore,
  live: LiveCourse,
  learnerId: string,
  now: string
): Promise<Standing> {
  const { course, release, run } = live;
  if (!run)
    return {
      open: { open: false, why: 'gone' },
      ways: [],
      enrolment: null,
      inside: null,
    };
  const [ways, enrolment] = await Promise.all([
    store.ways(learnerId, course.id, run.id),
    store.currentPass(learnerId, run.id),
  ]);
  // A later app may give this group days this code doesn't look at.
  const open: CourseOpen = isWord(RUN_MODES, run.mode)
    ? courseOpen(courseNow(course), ways, enrolment?.firstOpenedAt ?? null, now)
    : { open: false, why: 'unknown' };
  if (!open.open || !enrolment || !release?.outline)
    return {
      // Published, but by a later app whose words this one can't read.
      open:
        open.open && !release?.outline ? { open: false, why: 'unknown' } : open,
      ways,
      enrolment,
      inside: null,
    };
  const [progress, exceptions] = await Promise.all([
    store.progress(enrolment.id),
    store.exceptions(enrolment.id),
  ]);
  const { outline } = release;
  const places = placesOf(outline.items);
  const counting = open.ways as AccessRow[];
  const held = heldBy(counting, live.offers);
  const done = doneItems(progress);
  const mine = (id: string) => held.some((one) => holds(one, id, places));
  const handed = (id: string) => openedByHand(id, places, exceptions, now);
  const count = countOf(outline, done, mine, handed);
  // Once finished, finished: lessons added later don't take it back.
  const finished = enrolment.finishedAt !== null || count.finished;
  const lookup: Lookup = {
    places,
    held,
    exceptions,
    clocks: {
      bought: enrolment.clockAt,
      let_in: enrolment.createdAt,
      first_opened: enrolment.firstOpenedAt,
      run_start: run.startsAt,
    },
    done,
    finished,
    timezone: run.timezone ?? outline.timezone,
    now,
  };
  return {
    open,
    ways,
    enrolment,
    inside: {
      releaseId: release.id,
      outline,
      progress,
      exceptions,
      lookup,
      count,
      itemOpen: (itemId) => itemOpen(itemId, lookup),
      due: live.certificates.filter(
        (kind) =>
          kind.state === 'on' &&
          givesCertificate(counting, live, kind.id) &&
          certificateDue(kind.needs, finished, outline, done, mine, handed)
      ),
    },
  };
}

/** Whether a way in that counts has this kind of certificate in it. */
function givesCertificate(
  ways: readonly AccessRow[],
  live: LiveCourse,
  kind: string
): boolean {
  return ways.some((way) => {
    // Let in by hand to the whole course: everything in it.
    if (way.offerId === null) return true;
    const offer = live.offers.find((one) => one.id === way.offerId);
    // What they were promised when they bought, and what it has now.
    return [...way.terms.includes, ...(offer?.terms.includes ?? [])].some(
      (one) =>
        one.t === 'certificate' &&
        (!one.certificate || one.certificate === kind)
    );
  });
}

/**
 * Counts again from the rows and keeps it. After anything is done, when a
 * learner opens a course whose release changed, and by the job after a
 * publish. `finishedNow` is true once, for the email and the certificate.
 */
export async function recount(
  store: LearningStore,
  live: LiveCourse,
  learnerId: string,
  now: string
): Promise<{ standing: Standing; finishedNow: boolean }> {
  const standing = await standingOf(store, live, learnerId, now);
  const { inside, enrolment } = standing;
  if (!inside || !enrolment) return { standing, finishedNow: false };
  const finishedNow = await store.writeCount(enrolment.id, {
    releaseId: inside.releaseId,
    ...inside.count,
  });
  return { standing, finishedNow };
}

/** Whether the course itself is shut, for a page that knows nobody yet. */
export const shutForAll = (live: LiveCourse, now: string) =>
  courseShut(courseNow(live.course), now);
