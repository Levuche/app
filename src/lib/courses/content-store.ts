/*
 * A creator's courses: the course, its outline, each lesson's draft and
 * publishing (docs/COURSES.md). Every query is held to one workspace's page
 * and to whoever sells there now, as siteStore's are. The caller has asked
 * for the right role first: `edit` to write, `publish` to publish.
 *
 * Tiers, prices and certificates are in ./sale-store.ts, files in
 * ./media-store.ts, and what a learner's page reads in ./course-reader.ts.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { isLanguageTag } from '../language-tag.ts';
import { isZone, dayIn } from './clocks.ts';
import { newId, slugFrom } from './ids.ts';
import { lostBy, placesOf, type Placed } from './opens.ts';
import { type ItemChange, releaseChanges } from './release-changes.ts';
import {
  type DraftOffer,
  LEVELS_MAX,
  type PublishCode,
  type PublishProblem,
  publishProblems,
} from './publish-rules.ts';
import {
  between,
  inField,
  onlyIf,
  OWNED,
  type Refusal,
  refused,
  type Refused,
  type Scope,
  STEP,
  stoppedAsChanged,
  stoppedAsTaken,
} from './store-parts.ts';
import {
  type Body,
  checkBody,
  type Checked,
  checkCourseRules,
  checkFacts,
  checkItemRules,
  COURSE_STATES,
  type CourseRules,
  type CourseState,
  type Facts,
  isDay,
  isWord,
  ITEM_KINDS,
  type ItemKind,
  type ItemRules,
  LEARNER_AGES,
  mediaIn,
  type Outline,
  type Problem,
  PURPOSES,
  readBody,
  readCourseRules,
  readFacts,
  readItemRules,
  readNeeds,
  readOldBuyers,
  readOpens,
  readOutline,
  readState,
  type ReleaseItem,
  SUBJECTS,
  TEACHER_CONTACTS,
  TEACHING_KINDS,
  toStored,
} from './words.ts';

/** One page's courses, and one course's lessons and sections. */
export const COURSES_MAX = 100;
export const ITEMS_MAX = 1500;

export interface CourseDetails {
  title: string;
  summary: string | null;
  slug: string;
  language: string;
  timezone: string;
  subject: string;
  purpose: string;
  learnerAge: string;
  ageFrom: number | null;
  ageTo: number | null;
  teachingKind: string;
  teacherContact: string;
  facts: Facts;
  rules: CourseRules;
}
export interface Course extends CourseDetails {
  id: string;
  siteId: string;
  sellerId: string;
  state: CourseState;
  /** The last day it's open, while its state is ending. */
  endsOn: string | null;
  draftRev: number;
  publishedReleaseId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** What a lesson was when it was published. */
export interface VersionLine {
  id: string;
  number: number;
  title: string;
  seconds: number | null;
  createdBy: string;
  createdAt: string;
  /** It's the one learners see now. */
  live: boolean;
}

/** A section or lesson of the draft, without its body. */
export interface DraftItem {
  id: string;
  courseId: string;
  parent: string | null;
  position: number;
  kind: ItemKind | 'unknown';
  title: string;
  rules: ItemRules;
  /** Its own number: send it back with a save. */
  rev: number;
  updatedAt: string;
}
export interface ItemWithBody extends DraftItem {
  body: Body & { readable: boolean };
  siteId: string;
  deletedAt: string | null;
}

export const COURSE_COLUMNS = `c.id, c.site_id AS siteId, c.seller_id AS sellerId,
  c.slug, c.title, c.summary, c.state, c.language, c.timezone, c.subject,
  c.purpose, c.learner_age AS learnerAge, c.age_from AS ageFrom,
  c.age_to AS ageTo, c.teaching_kind AS teachingKind,
  c.teacher_contact AS teacherContact, c.facts_json AS facts,
  c.rules_json AS rules, c.ends_on AS endsOn, c.draft_rev AS draftRev,
  c.published_release_id AS publishedReleaseId, c.created_by AS createdBy,
  c.created_at AS createdAt, c.updated_at AS updatedAt,
  c.deleted_at AS deletedAt`;
type CourseRow = Omit<Course, 'facts' | 'rules' | 'state'> & {
  facts: string;
  rules: string;
  state: string;
};
export const toCourse = (row: CourseRow): Course => ({
  ...row,
  // A state this code doesn't know is shut, as a draft is.
  state: readState(COURSE_STATES, row.state, 'draft'),
  facts: readFacts(row.facts),
  rules: readCourseRules(row.rules),
});

const ITEM_COLUMNS = `i.id, i.course_id AS courseId, i.parent_id AS parent,
  i.position, i.kind, i.title, i.rules_json AS rules, i.rev,
  i.updated_at AS updatedAt`;
type ItemRow = Omit<DraftItem, 'rules' | 'kind'> & {
  rules: string;
  kind: string;
};
/** A body as it's published: without the team's own notes. */
const PUBLIC_BODY = `json_remove(i.body_json, '$.notes')`;
/** Whether an embed's address is YouTube's. checkBody wrote it: lowercase. */
const YOUTUBE_HOST = `substr(value ->> 'url', 9,
  instr(substr(value ->> 'url', 9), '/') - 1)`;
const ON_YOUTUBE = `(${YOUTUBE_HOST} IN ('youtu.be', 'youtube.com')
  OR ${YOUTUBE_HOST} LIKE '%.youtube.com'
  OR ${YOUTUBE_HOST} LIKE '%youtube-nocookie.com')`;

const toItem = (row: ItemRow): DraftItem => ({
  ...row,
  kind: isWord(ITEM_KINDS, row.kind) ? (row.kind as ItemKind) : 'unknown',
  rules: readItemRules(row.rules),
});

/** In reading order: a section, then all in it. */
function inOrder<Item extends Placed>(items: readonly Item[]): Item[] {
  const places = placesOf(items);
  const walk = (id: string | null): Item[] =>
    places.inside(id).flatMap((item) => [item, ...walk(item.id)]);
  return walk(null);
}

/* ------------------------------------------------------ what is saved */

interface Written {
  column: string;
  value: string | number | null;
}
const COLUMNS: Record<keyof CourseDetails, string> = {
  title: 'title',
  summary: 'summary',
  slug: 'slug',
  language: 'language',
  timezone: 'timezone',
  subject: 'subject',
  purpose: 'purpose',
  learnerAge: 'learner_age',
  ageFrom: 'age_from',
  ageTo: 'age_to',
  teachingKind: 'teaching_kind',
  teacherContact: 'teacher_contact',
  facts: 'facts_json',
  rules: 'rules_json',
};

/** Each detail checked, as its column keeps it. */
function written(details: Partial<CourseDetails>): Checked<Written[]> {
  const problems: Problem[] = [];
  const values: Written[] = [];
  const put = (name: keyof CourseDetails, value: string | number | null) =>
    values.push({ column: COLUMNS[name], value });
  const bad = (at: string, what: Problem['what'] = 'bad-value') =>
    problems.push({ at, what });
  const text = (
    name: 'title' | 'summary',
    value: string | null,
    most: number
  ) => {
    const trimmed = (value ?? '').trim();
    if (!trimmed && name === 'title') bad(name, 'missing');
    if (trimmed.length > most) bad(name, 'too-long');
    put(name, trimmed || null);
  };
  const word = (
    name: keyof CourseDetails,
    words: Readonly<Record<string, number>>,
    value: unknown
  ) => {
    if (!isWord(words, value))
      bad(
        name,
        Object.hasOwn(words, String(value)) ? 'not-yet' : 'unknown-word'
      );
    put(name, String(value));
  };
  for (const name of Object.keys(details) as (keyof CourseDetails)[]) {
    const value = details[name];
    if (value === undefined) continue;
    switch (name) {
      case 'title':
        text(name, value as string, 100);
        break;
      case 'summary':
        text(name, value as string | null, 200);
        break;
      case 'slug':
        if (slugFrom(String(value)) !== value) bad(name);
        put(name, String(value));
        break;
      case 'language':
        if (!isLanguageTag(value)) bad(name);
        put(name, String(value));
        break;
      case 'timezone':
        if (!isZone(value)) bad(name);
        put(name, String(value));
        break;
      case 'subject':
        word(name, SUBJECTS, value);
        break;
      case 'purpose':
        word(name, PURPOSES, value);
        break;
      case 'learnerAge':
        word(name, LEARNER_AGES, value);
        break;
      case 'teachingKind':
        word(name, TEACHING_KINDS, value);
        break;
      case 'teacherContact':
        word(name, TEACHER_CONTACTS, value);
        break;
      case 'ageFrom':
      case 'ageTo':
        if (
          value !== null &&
          !(Number.isSafeInteger(value) && +value >= 0 && +value <= 120)
        )
          bad(name);
        put(name, value as number | null);
        break;
      case 'facts': {
        const read = checkFacts(value);
        if (read.ok) put(name, toStored(read.value));
        else problems.push(...inField(name, read.problems));
        break;
      }
      case 'rules': {
        const read = checkCourseRules(value);
        if (read.ok) put(name, toStored(read.value));
        else problems.push(...inField(name, read.problems));
        break;
      }
      default:
        bad(name, 'unknown-field');
    }
  }
  return problems.length
    ? { ok: false, problems }
    : { ok: true, value: values };
}

export interface NewCourse extends Pick<
  CourseDetails,
  | 'title'
  | 'language'
  | 'timezone'
  | 'subject'
  | 'purpose'
  | 'learnerAge'
  | 'teachingKind'
  | 'teacherContact'
> {
  summary?: string | null;
  ageFrom?: number | null;
  ageTo?: number | null;
  facts?: Facts;
  rules?: CourseRules;
}
export interface NewItem {
  kind: ItemKind;
  title: string;
  /** The section it goes into; null for the top. */
  parent?: string | null;
  /** What it comes right after; null for the first, left out for the last. */
  after?: string | null;
  rules?: Partial<ItemRules>;
  body?: Body;
}
/** One to add with all in it, for many at once. */
export interface NewTree extends Omit<NewItem, 'parent' | 'after'> {
  inside?: readonly NewTree[];
}
interface ReadyTree {
  kind: ItemKind;
  title: string;
  rules: ItemRules;
  body: Body | null;
  inside: readonly ReadyTree[];
}

interface Deep {
  inside?: readonly Deep[];
}
/** How many levels a tree has; it stops counting past what may be. */
const deepOf = (trees: readonly Deep[], most = LEVELS_MAX + 1): number =>
  !trees.length || most === 0
    ? 0
    : 1 + Math.max(...trees.map((one) => deepOf(one.inside ?? [], most - 1)));

/** One to add, checked with all in it; `at` names it among its brothers. */
function checkNew(input: NewTree, at: string): Checked<ReadyTree> {
  const rules = checkItemRules(input.rules ?? {}, input.kind);
  const body = input.body ? checkBody(input.body, input.kind) : null;
  const title = input.title.trim();
  const inside = (input.inside ?? []).map((one, i) =>
    checkNew(one, `inside.${i}`)
  );
  const problems: Problem[] = [
    ...(isWord(ITEM_KINDS, input.kind)
      ? []
      : [{ at: 'kind', what: 'unknown-word' as const }]),
    ...(inside.length && input.kind !== 'section'
      ? [{ at: 'inside', what: 'unknown-field' as const }]
      : []),
    ...(title ? [] : [{ at: 'title', what: 'missing' as const }]),
    ...(title.length > 150 ? [{ at: 'title', what: 'too-long' as const }] : []),
    ...(rules.ok ? [] : inField('rules', rules.problems)),
    ...(!body || body.ok ? [] : inField('body', body.problems)),
    ...inside.flatMap((one) => (one.ok ? [] : one.problems)),
  ];
  if (problems.length || !rules.ok)
    return { ok: false, problems: at ? inField(at, problems) : problems };
  return {
    ok: true,
    value: {
      kind: input.kind,
      title,
      rules: rules.value,
      body: body?.ok ? body.value : null,
      inside: inside.flatMap((one) => (one.ok ? [one.value] : [])),
    },
  };
}
export interface ItemChanges {
  title?: string;
  rules?: Partial<ItemRules>;
  body?: Body;
}

export type OutlineRefusal =
  | Refusal
  | 'too-many'
  /** Its new place isn't a section, or not of this course. */
  | 'bad-parent'
  | 'too-deep'
  | 'into-itself';

export interface PublishInput {
  by: string;
  /** The draft the person looked at when they pressed Publish. */
  draftRev: number;
  /** What's new, for learners. */
  changeNote?: string | null;
  /** Tell learners about it. */
  notify?: boolean;
  /**
   * What happens to people who bought a tier that loses lessons: `keep`
   * leaves those open for them, `take` closes them. Left out, a publish
   * that would take something away is refused with `tier-loses`.
   */
  oldBuyers?: 'keep' | 'take';
}
/** Lessons a tier had in the last release and has no more. */
export interface TierLoss {
  offer: string;
  items: string[];
}
/** What a lesson could do better; nothing here stops a publish. */
export interface PublishHints {
  item: string;
  /** Pictures with no words for who can't see them. */
  undescribed: number;
  /** Videos and sounds with no captions and no text. */
  uncaptioned: number;
  /** Captions a computer wrote and nobody has read. */
  unread: number;
}
export interface PublishCheck {
  draftRev: number;
  stops: PublishProblem[];
  losses: TierLoss[];
  /** Whether the draft was touched since it was published. */
  changed: boolean;
  /** What learners see now; null before the first time. */
  live: Pick<Release, 'number' | 'publishedAt' | 'publishedBy'> | null;
  /** The draft's outline, for names. */
  items: Pick<ReleaseItem, 'id' | 'title' | 'kind'>[];
  changes: ItemChange[];
  /** The course's own name, answers or rules for finishing. */
  detailsChanged: boolean;
  hints: PublishHints[];
  /** Its tiers' names. */
  offers: { id: string; name: string }[];
}
export type Published =
  | { ok: true; releaseId: string; number: number; newVersions: number }
  | Refused<Refusal | 'nothing-new' | 'taken-down'>
  | { ok: false; reason: 'not-ready'; stops: PublishProblem[] }
  | { ok: false; reason: 'tier-loses'; losses: TierLoss[] };

export interface Release {
  id: string;
  courseId: string;
  number: number;
  draftRev: number;
  outline: Outline | null;
  facts: Facts;
  changeNote: string | null;
  notify: boolean;
  publishedBy: string;
  publishedAt: string;
}
export const RELEASE_COLUMNS = `r.id, r.course_id AS courseId, r.release_num AS number,
  r.draft_rev AS draftRev, r.outline_json AS outline, r.facts_json AS facts,
  r.change_note AS changeNote, r.notify, r.published_by AS publishedBy,
  r.published_at AS publishedAt`;
type ReleaseRow = Omit<Release, 'outline' | 'facts' | 'notify'> & {
  outline: string;
  facts: string;
  notify: 0 | 1;
};
export const toRelease = (row: ReleaseRow): Release => ({
  ...row,
  outline: readOutline(row.outline),
  facts: readFacts(row.facts),
  notify: row.notify === 1,
});

/** What a body is as text: the same text is the same lesson. */
async function hashOf(...parts: string[]) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(parts.join('\n'))
  );
  return Array.from(new Uint8Array(bytes), (one) =>
    one.toString(16).padStart(2, '0')
  ).join('');
}

/**
 * A course's tiers as one text: which there are, what each opens (its number
 * goes up with that) and who keeps what. Saving a tier doesn't change the
 * draft's number, so a publish compares this too.
 */
const TIERS_OF = `(SELECT json_group_array(json_array(id, terms_rev, state,
  old_buyers_json)) FROM (SELECT * FROM course_offers WHERE course_id = ?1
  ORDER BY id))`;

/** Bodies read at once while publishing: each may be half a megabyte. */
const BODIES_AT_ONCE = 20;

export function courseStore(
  db: D1Database,
  { workspaceId }: Scope,
  clock: () => Date = () => new Date()
) {
  const now = () => clock().toISOString();

  async function course(courseId: string): Promise<Course | null> {
    const row = await db
      .prepare(
        `SELECT ${COURSE_COLUMNS} FROM courses c
         WHERE c.id = ?2 AND c.deleted_at IS NULL AND ${OWNED}`
      )
      .bind(workspaceId, courseId)
      .first<CourseRow>();
    return row && toCourse(row);
  }

  /** The course is theirs, and its draft is still the one that was read. */
  const unchanged = (courseId: string, rev: number) =>
    onlyIf(
      db,
      `EXISTS (SELECT 1 FROM courses c WHERE c.id = ?2 AND c.draft_rev = ?3
        AND c.deleted_at IS NULL AND ${OWNED})`
    ).bind(workspaceId, courseId, rev);

  const bump = (courseId: string) =>
    db
      .prepare(
        `UPDATE courses SET draft_rev = draft_rev + 1, updated_at = ?2
         WHERE id = ?1`
      )
      .bind(courseId, now());

  /** Which of these files aren't this seller's on this page, or are gone. */
  async function strangeMedia(siteId: string, ids: readonly string[]) {
    if (!ids.length) return [];
    const { results } = await db
      .prepare(
        `SELECT m.id FROM course_media m
         JOIN sites s ON s.id = m.site_id AND s.seller_ref = m.seller_id
         WHERE m.site_id = ?1 AND m.deleted_at IS NULL
           AND m.id IN (SELECT value FROM json_each(?2))`
      )
      .bind(siteId, JSON.stringify(ids))
      .all<{ id: string }>();
    const known = new Set(results.map((one) => one.id));
    return ids.filter((id) => !known.has(id));
  }

  /** The files a draft shows, written again whole. */
  const usesOf = (
    usedBy: 'item' | 'course',
    usedId: string,
    uses: readonly { block: string; media: string }[]
  ) => [
    db
      .prepare(
        `DELETE FROM course_media_uses
         WHERE used_by = ?1 AND used_id = ?2 AND version_id = ''`
      )
      .bind(usedBy, usedId),
    db
      .prepare(
        `INSERT INTO course_media_uses (used_by, used_id, version_id, block_id, media_id)
         SELECT ?1, ?2, '', value ->> 'block', value ->> 'media'
         FROM json_each(?3)`
      )
      .bind(usedBy, usedId, JSON.stringify(uses)),
  ];

  const trailerOf = (facts: Facts) =>
    facts.trailer_media
      ? [{ block: 'trailer', media: facts.trailer_media }]
      : [];

  /** Runs a batch that `onlyIf` guards. */
  async function guarded(
    statements: Parameters<D1Database['batch']>[0]
  ): Promise<Refused<'changed'> | null> {
    try {
      await db.batch(statements);
      return null;
    } catch (error) {
      if (stoppedAsChanged(error)) return refused('changed');
      throw error;
    }
  }

  async function outline(courseId: string): Promise<DraftItem[]> {
    const { results } = await db
      .prepare(
        `SELECT ${ITEM_COLUMNS} FROM course_items i
         JOIN courses c ON c.id = i.course_id
         WHERE i.course_id = ?2 AND i.deleted_at IS NULL
           AND c.deleted_at IS NULL AND ${OWNED}
         ORDER BY i.position, i.id`
      )
      .bind(workspaceId, courseId)
      .all<ItemRow>();
    return inOrder(results.map(toItem));
  }

  async function item(itemId: string): Promise<ItemWithBody | null> {
    const row = await db
      .prepare(
        `SELECT ${ITEM_COLUMNS}, i.body_json AS body, c.site_id AS siteId,
           i.deleted_at AS deletedAt
         FROM course_items i JOIN courses c ON c.id = i.course_id
         WHERE i.id = ?2 AND c.deleted_at IS NULL AND ${OWNED}`
      )
      .bind(workspaceId, itemId)
      .first<
        ItemRow & {
          body: string | null;
          siteId: string;
          deletedAt: string | null;
        }
      >();
    return (
      row && {
        ...toItem(row),
        siteId: row.siteId,
        deletedAt: row.deletedAt,
        body: readBody(row.body),
      }
    );
  }

  /**
   * Where something goes: its place, and any brothers that must move over
   * because there's no room left between two of them.
   */
  function placeIn(
    items: readonly DraftItem[],
    parent: string | null,
    after: string | null | undefined,
    moving?: string
  ): { position: number; others: Record<string, number> } | null {
    const row = items.filter(
      (one) => one.parent === parent && one.id !== moving
    );
    const at =
      after === undefined
        ? row.length
        : after === null
          ? 0
          : row.findIndex((one) => one.id === after) + 1;
    if (after && at === 0) return null;
    const position = between(row[at - 1]?.position, row[at]?.position);
    if (position !== null) return { position, others: {} };
    return {
      position: (at + 1) * STEP,
      others: Object.fromEntries(
        row.map((one, i) => [one.id, (i < at ? i + 1 : i + 2) * STEP])
      ),
    };
  }

  const makeRoom = (courseId: string, others: Record<string, number>) =>
    Object.keys(others).length
      ? [
          db
            .prepare(
              `UPDATE course_items SET position =
                 (SELECT value FROM json_each(?2) WHERE key = course_items.id)
               WHERE course_id = ?1 AND id IN (SELECT key FROM json_each(?2))`
            )
            .bind(courseId, JSON.stringify(others)),
        ]
      : [];

  /** Whether something may stand in a section, `deep` levels of its own. */
  function mayStandIn(
    items: readonly DraftItem[],
    parent: string | null,
    deep: number
  ): Refused<'bad-parent' | 'too-deep'> | null {
    const places = placesOf(items);
    if (parent !== null && places.get(parent)?.kind !== 'section')
      return refused('bad-parent');
    const level = parent === null ? 0 : places.line(parent).length;
    return level + deep > LEVELS_MAX ? refused('too-deep') : null;
  }

  /** What the draft would be as a release, and what stands in the way. */
  async function readDraft(courseId: string) {
    const [
      courses,
      items,
      versions,
      files,
      offers,
      certificates,
      runs,
      live,
      trailers,
      tiersNow,
    ] = await db.batch([
      db
        .prepare(
          `SELECT ${COURSE_COLUMNS} FROM courses c
             WHERE c.id = ?2 AND c.deleted_at IS NULL AND ${OWNED}`
        )
        .bind(workspaceId, courseId),
      // What is in each body is counted there: none is read here.
      db
        .prepare(
          `SELECT ${ITEM_COLUMNS},
               coalesce(json_array_length(i.body_json, '$.blocks'), 0) AS blocks,
               coalesce(json_array_length(i.body_json, '$.questions'), 0)
                 AS questions,
               json_extract(i.body_json, '$.quiz.pass_mark_percent') AS passMark,
               (SELECT count(*) FROM json_each(i.body_json, '$.blocks')
                 WHERE value ->> 'type' IN ('video', 'audio')) AS films,
               (SELECT count(*) FROM json_each(i.body_json, '$.questions')
                 WHERE value ->> 'type' <> 'long_text'
                 AND json_type(value, '$.right') IS NULL)
               + (SELECT count(*) FROM json_each(i.body_json, '$.blocks')
                 WHERE value ->> 'type' = 'question'
                 AND value ->> '$.question.type' <> 'long_text'
                 AND json_type(value, '$.question.right') IS NULL) AS unmarked,
               (SELECT count(*) FROM json_each(i.body_json, '$.blocks')
                 WHERE value ->> 'type' = 'embed' AND ${ON_YOUTUBE}) AS youtube
             FROM course_items i
             WHERE i.course_id = ?1 AND i.deleted_at IS NULL
             ORDER BY i.position, i.id`
        )
        .bind(courseId),
      // The newest version of each lesson, and whether the draft is it.
      db
        .prepare(
          `SELECT i.id AS item, v.id AS version, v.version_num AS number,
               v.body_json IS ${PUBLIC_BODY} AND v.title IS i.title
                 AND v.language IS c.language AS same
             FROM course_items i JOIN courses c ON c.id = i.course_id
             JOIN course_item_versions v ON v.item_id = i.id
               AND v.version_num = (SELECT max(version_num)
                 FROM course_item_versions WHERE item_id = i.id)
             WHERE i.course_id = ?1 AND i.deleted_at IS NULL`
        )
        .bind(courseId),
      db
        .prepare(
          `SELECT u.used_id AS item, u.media_id AS media, m.state,
               m.check_state AS checked, m.deleted_at AS deletedAt, m.seconds,
               m.kind
             FROM course_items i
             JOIN course_media_uses u ON u.used_by = 'item'
               AND u.used_id = i.id AND u.version_id = ''
             JOIN course_media m ON m.id = u.media_id
             WHERE i.course_id = ?1 AND i.deleted_at IS NULL`
        )
        .bind(courseId),
      db
        .prepare(
          `SELECT id, opens_json AS opens, old_buyers_json AS oldBuyers, state
             FROM course_offers WHERE course_id = ?1 ORDER BY position, id`
        )
        .bind(courseId),
      db
        .prepare(
          `SELECT id, needs_json AS needs FROM course_certificates
             WHERE course_id = ?1 AND state = 'on'`
        )
        .bind(courseId),
      db
        .prepare(
          `SELECT starts_at AS startsAt FROM course_runs
             WHERE course_id = ?1 AND is_default = 1`
        )
        .bind(courseId),
      db
        .prepare(
          `SELECT r.id, r.release_num AS number, r.draft_rev AS draftRev,
               r.outline_json AS outline FROM courses c
             JOIN course_releases r ON r.id = c.published_release_id
             WHERE c.id = ?1`
        )
        .bind(courseId),
      db
        .prepare(
          `SELECT u.media_id AS media, m.state, m.check_state AS checked,
               m.deleted_at AS deletedAt
             FROM course_media_uses u JOIN course_media m ON m.id = u.media_id
             WHERE u.used_by = 'course' AND u.used_id = ?1 AND u.version_id = ''`
        )
        .bind(courseId),
      db.prepare(`SELECT ${TIERS_OF} AS tiers`).bind(courseId),
    ]);
    const row = courses.results[0] as CourseRow | undefined;
    if (!row) return null;
    type Counted = ItemRow & {
      blocks: number;
      questions: number;
      passMark: number | null;
      films: number;
      unmarked: number;
      youtube: number;
    };
    const counted = items.results as unknown as Counted[];
    const newest = new Map(
      (
        versions.results as {
          item: string;
          version: string;
          number: number;
          same: 0 | 1;
        }[]
      ).map((one) => [one.item, one])
    );
    interface File {
      item?: string;
      media: string;
      state: string;
      checked: string;
      deletedAt: string | null;
    }
    const used = files.results as unknown as (File & {
      item: string;
      seconds: number | null;
      kind: string;
    })[];
    const seconds = new Map<string, number>();
    for (const one of used)
      if ((one.kind === 'video' || one.kind === 'audio') && one.seconds)
        seconds.set(one.item, (seconds.get(one.item) ?? 0) + one.seconds);
    const drafted = inOrder(counted.map(toItem)).map((one): ReleaseItem => ({
      id: one.id,
      parent: one.parent,
      kind: one.kind,
      title: one.title,
      version: newest.get(one.id)?.version ?? null,
      rules: one.rules,
      seconds: seconds.get(one.id) ?? null,
    }));
    const read = toCourse(row);
    const tiers = (
      offers.results as {
        id: string;
        opens: string;
        oldBuyers: string | null;
        state: string;
      }[]
    ).map((one) => ({
      id: one.id,
      opens: readOpens(one.opens),
      kept: readOldBuyers(one.oldBuyers),
      state: one.state,
    }));
    const last = live.results[0] as
      | { id: string; number: number; draftRev: number; outline: string }
      | undefined;
    const before = last ? readOutline(last.outline) : null;
    const stops = publishProblems({
      rules: read.rules,
      items: drafted,
      bodies: new Map(counted.map((one) => [one.id, one])),
      files: [...used, ...(trailers.results as unknown as File[])].flatMap(
        ({ item, media, state, checked, deletedAt }) => {
          const code: PublishCode | null = deletedAt
            ? 'file-missing'
            : checked === 'blocked'
              ? 'file-blocked'
              : state !== 'ready'
                ? 'file-not-ready'
                : checked !== 'clear'
                  ? 'file-not-checked'
                  : null;
          return code ? [{ item, media, code }] : [];
        }
      ),
      offers: tiers.filter(
        (one) => one.state !== 'closed'
      ) satisfies DraftOffer[],
      certificates: (
        certificates.results as { id: string; needs: string }[]
      ).map((one) => ({ id: one.id, needs: readNeeds(one.needs) })),
      unproved: (read.facts.claims ?? []).filter((one) => !one.proof).length,
      runStarts: Boolean(
        (runs.results[0] as { startsAt: string | null } | undefined)?.startsAt
      ),
    });
    // A closed tier's people still have it; a draft one never had any.
    const losses: TierLoss[] = before
      ? tiers.flatMap((tier) => {
          if (tier.state === 'draft') return [];
          const items = lostBy(
            { opens: tier.opens, places: placesOf(before.items) },
            { opens: tier.opens, places: placesOf(drafted) }
          ).filter((id) => !tier.kept.some((one) => one.item === id));
          return items.length ? [{ offer: tier.id, items }] : [];
        })
      : [];
    return {
      course: read,
      drafted,
      newest,
      tiers,
      tiersNow: (tiersNow.results[0] as { tiers: string }).tiers,
      last,
      before,
      stops,
      losses,
    };
  }

  /** Lessons whose draft isn't their newest version, as new versions. */
  async function newVersions(
    courseId: string,
    language: string,
    drafted: readonly ReleaseItem[],
    newest: ReadonlyMap<string, { number: number; same: 0 | 1 }>
  ) {
    const changed = drafted.filter(
      (one) => one.kind !== 'section' && newest.get(one.id)?.same !== 1
    );
    const made: {
      id: string;
      item: string;
      number: number;
      hash: string;
      seconds: number | null;
    }[] = [];
    for (let i = 0; i < changed.length; i += BODIES_AT_ONCE) {
      const some = changed.slice(i, i + BODIES_AT_ONCE);
      const { results } = await db
        .prepare(
          `SELECT i.id, i.title, ${PUBLIC_BODY} AS body FROM course_items i
           WHERE i.course_id = ?1 AND i.id IN (SELECT value FROM json_each(?2))`
        )
        .bind(courseId, JSON.stringify(some.map((one) => one.id)))
        .all<{ id: string; title: string; body: string | null }>();
      for (const row of results)
        made.push({
          id: newId(),
          item: row.id,
          number: (newest.get(row.id)?.number ?? 0) + 1,
          hash: await hashOf(row.title, language, row.body ?? ''),
          seconds: some.find((one) => one.id === row.id)?.seconds ?? null,
        });
    }
    return made;
  }

  /** Checked ones with all in them, side by side in one place. */
  async function addAll(
    courseId: string,
    trees: readonly ReadyTree[],
    to: { parent?: string | null; after?: string | null },
    rev: number
  ): Promise<{ ok: true; ids: string[] } | Refused<OutlineRefusal>> {
    const mine = await course(courseId);
    if (!mine) return refused('gone');
    const items = await outline(courseId);
    const parent = to.parent ?? null;
    const wrong = mayStandIn(items, parent, deepOf(trees));
    if (wrong) return wrong;
    const place = placeIn(items, parent, to.after);
    if (!place) return refused('changed');
    const row = items.filter((one) => one.parent === parent);
    const at =
      to.after === undefined
        ? row.length
        : row.findIndex((one) => one.id === to.after) + 1;
    // One goes between two others; several move those after them along.
    const last = at === row.length;
    const others =
      last || trees.length === 1
        ? place.others
        : Object.fromEntries(
            row.map((one, i) => [
              one.id,
              (i < at ? i + 1 : i + 1 + trees.length) * STEP,
            ])
          );
    const from = last || trees.length === 1 ? place.position : (at + 1) * STEP;

    const rows: {
      id: string;
      parent: string | null;
      position: number;
      kind: ItemKind;
      title: string;
      rules: unknown;
      body: unknown;
    }[] = [];
    const uses: { id: string; block: string; media: string }[] = [];
    const walk = (
      list: readonly ReadyTree[],
      within: string | null,
      first: number
    ) =>
      list.forEach((one, i) => {
        const id = newId();
        rows.push({
          id,
          parent: within,
          position: first + i * STEP,
          kind: one.kind,
          title: one.title,
          rules: JSON.parse(toStored(one.rules)),
          body: one.body ? JSON.parse(toStored(one.body)) : null,
        });
        if (one.body)
          uses.push(...mediaIn(one.body).map((use) => ({ id, ...use })));
        walk(one.inside, id, STEP);
      });
    walk(trees, parent, from);
    if (items.length + rows.length > ITEMS_MAX) return refused('too-many');
    const strange = await strangeMedia(mine.siteId, [
      ...new Set(uses.map((one) => one.media)),
    ]);
    if (strange.length)
      return refused(
        'bad-value',
        strange.map((id) => ({ at: `body.media.${id}`, what: 'bad-value' }))
      );
    const when = now();
    const stopped = await guarded([
      unchanged(courseId, rev),
      ...makeRoom(courseId, others),
      db
        .prepare(
          `INSERT INTO course_items (id, course_id, parent_id, position, kind,
             title, rules_json, body_json, created_at, updated_at)
           SELECT value ->> 'id', ?1, value ->> 'parent',
             value ->> 'position', value ->> 'kind', value ->> 'title',
             value -> 'rules', nullif(value -> 'body', 'null'), ?3, ?3
           FROM json_each(?2)`
        )
        .bind(courseId, JSON.stringify(rows), when),
      db
        .prepare(
          `INSERT INTO course_media_uses (used_by, used_id, version_id, block_id, media_id)
           SELECT 'item', value ->> 'id', '', value ->> 'block',
             value ->> 'media' FROM json_each(?1)`
        )
        .bind(JSON.stringify(uses)),
      bump(courseId),
    ]);
    return stopped ?? { ok: true, ids: rows.map((one) => one.id) };
  }

  return {
    course,
    outline,
    item,

    /** This page's courses, the newest first. */
    async list(): Promise<Course[]> {
      const { results } = await db
        .prepare(
          `SELECT ${COURSE_COLUMNS} FROM courses c
           WHERE c.deleted_at IS NULL AND ${OWNED}
           ORDER BY c.created_at DESC, c.id`
        )
        .bind(workspaceId)
        .all<CourseRow>();
      return results.map(toCourse);
    },

    /**
     * For the list of courses: how many lessons each has, and whether its
     * draft holds changes learners don't see yet.
     */
    async counts(): Promise<
      Record<string, { steps: number; changed: boolean }>
    > {
      const { results } = await db
        .prepare(
          `SELECT c.id, (SELECT count(*) FROM course_items i
               WHERE i.course_id = c.id AND i.deleted_at IS NULL
                 AND i.kind <> 'section') AS steps,
             r.draft_rev IS NOT NULL AND r.draft_rev <> c.draft_rev AS changed
           FROM courses c
           LEFT JOIN course_releases r ON r.id = c.published_release_id
           WHERE c.deleted_at IS NULL AND ${OWNED}`
        )
        .bind(workspaceId)
        .all<{ id: string; steps: number; changed: 0 | 1 }>();
      return Object.fromEntries(
        results.map((one) => [
          one.id,
          { steps: one.steps, changed: one.changed === 1 },
        ])
      );
    },

    /**
     * A new course, as a draft, with its open run. `no-seller`: the page has
     * nobody who sells yet, so Start selling comes first.
     */
    async create(
      input: NewCourse,
      by: string
    ): Promise<
      { ok: true; course: Course } | Refused<Refusal | 'no-seller' | 'too-many'>
    > {
      const details = written({
        facts: {},
        rules: { finish: [{ t: 'all_required' }], names: [] },
        ...input,
      });
      const missing = (
        [
          'title',
          'language',
          'timezone',
          'subject',
          'purpose',
          'learnerAge',
          'teachingKind',
          'teacherContact',
        ] as const
      ).filter((name) => input[name] === undefined);
      if (!details.ok || missing.length)
        return refused('bad-value', [
          ...missing.map((at) => ({ at, what: 'missing' as const })),
          ...(details.ok ? [] : details.problems),
        ]);
      const site = await db
        .prepare(
          `SELECT id, seller_ref AS sellerId FROM sites
           WHERE workspace_id = ?1 AND status != 'deleted'`
        )
        .bind(workspaceId)
        .first<{ id: string; sellerId: string | null }>();
      if (!site) return refused('gone');
      if (!site.sellerId) return refused('no-seller');
      const strange = await strangeMedia(
        site.id,
        trailerOf(input.facts ?? {}).map((one) => one.media)
      );
      if (strange.length)
        return refused('bad-value', [
          { at: 'facts.trailer_media', what: 'bad-value' },
        ]);
      const { results: others } = await db
        .prepare(
          `SELECT slug FROM courses
           WHERE site_id = ?1 AND seller_id = ?2 AND deleted_at IS NULL`
        )
        .bind(site.id, site.sellerId)
        .all<{ slug: string }>();
      if (others.length >= COURSES_MAX) return refused('too-many');
      const taken = new Set(others.map((one) => one.slug));
      const wanted = slugFrom(input.title);
      const id = newId();
      const at = now();
      // Another tab may take the same one meanwhile.
      for (let n = 1; n <= COURSES_MAX * 2; n++) {
        const slug = n === 1 ? wanted : `${wanted}-${n}`;
        if (taken.has(slug)) continue;
        const values = [...details.value, { column: 'slug', value: slug }];
        const names = values.map((one) => one.column).join(', ');
        const marks = values.map((_, i) => `?${i + 7}`).join(', ');
        try {
          await db.batch([
            db
              .prepare(
                `INSERT INTO courses (id, site_id, seller_id, created_by,
                   created_at, updated_at, state, ${names})
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, ${marks})`
              )
              .bind(
                id,
                site.id,
                site.sellerId,
                by,
                at,
                'draft',
                ...values.map((one) => one.value)
              ),
            db
              .prepare(
                `INSERT INTO course_runs (id, course_id, is_default, mode, state, created_at)
                 VALUES (?1, ?2, 1, 'open', 'open', ?3)`
              )
              .bind(newId(), id, at),
            ...usesOf('course', id, trailerOf(input.facts ?? {})),
          ]);
        } catch (error) {
          if (!stoppedAsTaken(error)) throw error;
          continue;
        }
        const made = await course(id);
        return made ? { ok: true, course: made } : refused('gone');
      }
      return refused('too-many');
    },

    /**
     * Saves some of a course's details. `seen` is what the screen showed of
     * those same ones: another value there now means `changed`.
     */
    async saveDetails(
      courseId: string,
      changes: Partial<CourseDetails>,
      seen: Partial<CourseDetails> = {}
    ): Promise<{ ok: true; draftRev: number } | Refused<Refusal | 'taken'>> {
      const next = written(changes);
      if (!next.ok) return refused('bad-value', next.problems);
      const had = written(seen);
      // What the screen showed came from here, so it always reads.
      if (!had.ok) return refused('bad-value', had.problems);
      const mine = await course(courseId);
      if (!mine) return refused('gone');
      if (!next.value.length) return { ok: true, draftRev: mine.draftRev };
      const uses = changes.facts ? trailerOf(changes.facts) : null;
      if (
        uses &&
        (
          await strangeMedia(
            mine.siteId,
            uses.map((one) => one.media)
          )
        ).length
      )
        return refused('bad-value', [
          { at: 'facts.trailer_media', what: 'bad-value' },
        ]);
      const same = had.value
        .map((one, i) => `AND c.${one.column} IS ?${i + 3}`)
        .join(' ');
      const sets = next.value
        .map((one, i) => `${one.column} = ?${i + 3}`)
        .join(', ');
      try {
        const results = await db.batch<{ draftRev: number }>([
          onlyIf(
            db,
            `EXISTS (SELECT 1 FROM courses c WHERE c.id = ?2
              AND c.deleted_at IS NULL AND ${OWNED} ${same})`
          ).bind(workspaceId, courseId, ...had.value.map((one) => one.value)),
          db
            .prepare(
              `UPDATE courses SET draft_rev = draft_rev + 1, updated_at = ?2,
                 ${sets} WHERE id = ?1 RETURNING draft_rev AS draftRev`
            )
            .bind(courseId, now(), ...next.value.map((one) => one.value)),
          ...(uses ? usesOf('course', courseId, uses) : []),
        ]);
        return { ok: true, draftRev: results[1].results[0].draftRev };
      } catch (error) {
        if (stoppedAsChanged(error)) return refused('changed');
        // Only the short name is one of a kind.
        if (stoppedAsTaken(error)) return refused('taken');
        throw error;
      }
    },

    /**
     * Closes a course to new buyers, opens it again, or ends it on a day.
     * Going live the first time is `publish`; taking one down is the team's
     * (takeDownCourse).
     */
    async setState(
      courseId: string,
      to: 'published' | 'closed_to_new' | 'ending' | 'ended',
      endsOn: string | null = null
    ): Promise<
      { ok: true } | Refused<Refusal | 'not-published' | 'taken-down'>
    > {
      const mine = await course(courseId);
      if (!mine) return refused('gone');
      if (mine.state === 'taken_down') return refused('taken-down');
      if (!mine.publishedReleaseId) return refused('not-published');
      if (
        to === 'ending' &&
        (!isDay(endsOn) || endsOn < dayIn(now(), mine.timezone)!)
      )
        return refused('bad-value', [{ at: 'endsOn', what: 'bad-value' }]);
      const { meta } = await db
        .prepare(
          `UPDATE courses AS c SET state = ?3, ends_on = ?4, updated_at = ?5
           WHERE c.id = ?2 AND c.state = ?6 AND c.deleted_at IS NULL
             AND ${OWNED}`
        )
        .bind(
          workspaceId,
          courseId,
          to,
          to === 'ending' ? endsOn : null,
          now(),
          mine.state
        )
        .run();
      return meta.changes ? { ok: true } : refused('changed');
    },

    /**
     * Takes a course away. Refused while it can be bought, and while anyone
     * may enter: `anyoneIn` asks the learners' database
     * (learningStore's `anyoneIn`).
     */
    async remove(
      courseId: string,
      anyoneIn: (courseId: string) => Promise<boolean>
    ): Promise<{ ok: true } | Refused<Refusal | 'on-sale' | 'has-people'>> {
      const mine = await course(courseId);
      if (!mine) return refused('gone');
      if (await anyoneIn(courseId)) return refused('has-people');
      const at = now();
      // In the same step as the check that nothing is on sale, so nobody
      // buys it in between.
      const [removed] = await db.batch([
        db
          .prepare(
            `UPDATE courses AS c SET deleted_at = ?3, updated_at = ?3
             WHERE c.id = ?2 AND c.deleted_at IS NULL AND ${OWNED}
             AND NOT EXISTS (SELECT 1 FROM course_prices p
               WHERE p.course_id = c.id AND p.state = 'on_sale')`
          )
          .bind(workspaceId, courseId, at),
        // Its files are free to go once nothing shows them. A logo on
        // certificates people have stays: those are good for ever.
        db
          .prepare(
            `DELETE FROM course_media_uses WHERE changes() > 0 AND (
               (used_by = 'item' AND used_id IN
                 (SELECT id FROM course_items WHERE course_id = ?1))
               OR (used_by = 'course' AND used_id = ?1)
               OR (used_by = 'certificate' AND version_id = '' AND used_id IN
                 (SELECT id FROM course_certificates WHERE course_id = ?1)))`
          )
          .bind(courseId),
      ]);
      return removed.meta.changes ? { ok: true } : refused('on-sale');
    },

    /** Lessons and sections taken out of the draft, the last one first. */
    async removedItems(courseId: string): Promise<DraftItem[]> {
      const { results } = await db
        .prepare(
          `SELECT ${ITEM_COLUMNS} FROM course_items i
           JOIN courses c ON c.id = i.course_id
           WHERE i.course_id = ?2 AND i.deleted_at IS NOT NULL
             AND c.deleted_at IS NULL AND ${OWNED}
           ORDER BY i.deleted_at DESC, i.position LIMIT 200`
        )
        .bind(workspaceId, courseId)
        .all<ItemRow>();
      return results.map(toItem);
    },

    /** Adds a section or a lesson. `rev` is the course's draftRev as seen. */
    async addItem(
      courseId: string,
      input: NewItem,
      rev: number
    ): Promise<{ ok: true; id: string } | Refused<OutlineRefusal>> {
      const { parent, after, ...one } = input;
      const read = checkNew(one, '');
      if (!read.ok) return refused('bad-value', read.problems);
      const added = await addAll(
        courseId,
        [read.value],
        { parent, after },
        rev
      );
      return added.ok ? { ok: true, id: added.ids[0] } : added;
    },

    /**
     * Adds many at once, sections with all in them, all or none: a folder of
     * files, a pasted list. `ids` are in reading order.
     */
    async addItems(
      courseId: string,
      input: readonly NewTree[],
      to: { parent?: string | null; after?: string | null },
      rev: number
    ): Promise<{ ok: true; ids: string[] } | Refused<OutlineRefusal>> {
      // Nobody has so deep a tree by hand, and it's read by a function that
      // calls itself.
      if (deepOf(input) > LEVELS_MAX) return refused('too-deep');
      const read = input.map((one, i) => checkNew(one, `${i}`));
      const problems = read.flatMap((one) => (one.ok ? [] : one.problems));
      if (problems.length || !input.length)
        return refused('bad-value', problems);
      return addAll(
        courseId,
        read.flatMap((one) => (one.ok ? [one.value] : [])),
        to,
        rev
      );
    },

    /**
     * A copy of a lesson, or of a section with all in it, right after it.
     * A rule that names something inside the section names its copy there.
     */
    async copyItem(
      itemId: string,
      rev: number,
      title?: string
    ): Promise<{ ok: true; id: string } | Refused<OutlineRefusal>> {
      const mine = await item(itemId);
      if (!mine || mine.deletedAt || mine.kind === 'unknown')
        return refused('gone');
      const items = await outline(mine.courseId);
      const were = [
        items.find((one) => one.id === itemId)!,
        ...placesOf(items).under(itemId),
      ];
      if (items.length + were.length > ITEMS_MAX) return refused('too-many');
      const place = placeIn(items, mine.parent, itemId);
      if (!place) return refused('changed');
      const copyOf = new Map(were.map((one) => [one.id, newId()]));
      const list = JSON.stringify(
        were.map((one) => ({
          from: one.id,
          id: copyOf.get(one.id),
          parent: one.id === itemId ? one.parent : copyOf.get(one.parent ?? ''),
          position: one.id === itemId ? place.position : one.position,
          title: (one.id === itemId && title?.trim()) || one.title,
          rules: {
            v: 1,
            ...one.rules,
            availability: one.rules.availability.map((rule) =>
              'item' in rule
                ? { ...rule, item: copyOf.get(rule.item) ?? rule.item }
                : rule
            ),
          },
        }))
      );
      const at = now();
      const stopped = await guarded([
        unchanged(mine.courseId, rev),
        ...makeRoom(mine.courseId, place.others),
        db
          .prepare(
            `INSERT INTO course_items (id, course_id, parent_id, position, kind,
               title, rules_json, body_json, created_at, updated_at)
             SELECT j.value ->> 'id', i.course_id, j.value ->> 'parent',
               j.value ->> 'position', i.kind,
               substr(j.value ->> 'title', 1, 150), j.value -> 'rules',
               i.body_json, ?2, ?2
             FROM json_each(?1) j
             JOIN course_items i ON i.id = j.value ->> 'from'`
          )
          .bind(list, at),
        db
          .prepare(
            `INSERT INTO course_media_uses (used_by, used_id, version_id, block_id, media_id)
             SELECT 'item', j.value ->> 'id', '', u.block_id, u.media_id
             FROM json_each(?1) j JOIN course_media_uses u
               ON u.used_by = 'item' AND u.used_id = j.value ->> 'from'
               AND u.version_id = ''`
          )
          .bind(list),
        bump(mine.courseId),
      ]);
      return stopped ?? { ok: true, id: copyOf.get(itemId)! };
    },

    /**
     * Saves the rules of many at once, all or none: a lesson a day, or a
     * section a week. Whole rules, as `outline` answered them.
     */
    async saveRules(
      courseId: string,
      rules: Readonly<Record<string, ItemRules>>,
      rev: number
    ): Promise<{ ok: true } | Refused> {
      const items = new Map(
        (await outline(courseId)).map((one) => [one.id, one])
      );
      const problems: Problem[] = [];
      const next: Record<string, unknown> = {};
      for (const [id, one] of Object.entries(rules)) {
        const mine = items.get(id);
        if (!mine || mine.kind === 'unknown') return refused('gone');
        const read = checkItemRules(one, mine.kind);
        if (read.ok) next[id] = JSON.parse(toStored(read.value));
        else problems.push(...inField(id, read.problems));
      }
      if (problems.length) return refused('bad-value', problems);
      if (!Object.keys(next).length) return { ok: true };
      const stopped = await guarded([
        unchanged(courseId, rev),
        db
          .prepare(
            `UPDATE course_items SET rev = rev + 1, updated_at = ?3,
               rules_json = (SELECT value FROM json_each(?2)
                 WHERE key = course_items.id)
             WHERE course_id = ?1 AND id IN (SELECT key FROM json_each(?2))`
          )
          .bind(courseId, JSON.stringify(next), now()),
        bump(courseId),
      ]);
      return stopped ?? { ok: true };
    },

    /**
     * Saves one lesson: its title, rules or text. Only its own number is
     * compared, so two people can work on two lessons at once.
     */
    async saveItem(
      itemId: string,
      changes: ItemChanges,
      rev: number
    ): Promise<{ ok: true; rev: number } | Refused> {
      const mine = await item(itemId);
      if (!mine || mine.deletedAt || mine.kind === 'unknown')
        return refused('gone');
      const title = changes.title?.trim();
      const rules = changes.rules && checkItemRules(changes.rules, mine.kind);
      const body = changes.body && checkBody(changes.body, mine.kind);
      const problems: Problem[] = [
        ...(title === '' ? [{ at: 'title', what: 'missing' as const }] : []),
        ...(title && title.length > 150
          ? [{ at: 'title', what: 'too-long' as const }]
          : []),
        ...(!rules || rules.ok ? [] : inField('rules', rules.problems)),
        ...(!body || body.ok ? [] : inField('body', body.problems)),
      ];
      if (problems.length) return refused('bad-value', problems);
      const uses = body?.ok ? mediaIn(body.value) : null;
      const strange = await strangeMedia(
        mine.siteId,
        (uses ?? []).map((one) => one.media)
      );
      if (strange.length)
        return refused(
          'bad-value',
          strange.map((id) => ({ at: `body.media.${id}`, what: 'bad-value' }))
        );
      const stopped = await guarded([
        onlyIf(
          db,
          `EXISTS (SELECT 1 FROM course_items i
            JOIN courses c ON c.id = i.course_id
            WHERE i.id = ?2 AND i.rev = ?3 AND i.deleted_at IS NULL
              AND c.deleted_at IS NULL AND ${OWNED})`
        ).bind(workspaceId, itemId, rev),
        db
          .prepare(
            `UPDATE course_items SET title = coalesce(?2, title),
               rules_json = coalesce(?3, rules_json),
               body_json = coalesce(?4, body_json),
               rev = rev + 1, updated_at = ?5 WHERE id = ?1`
          )
          .bind(
            itemId,
            title ?? null,
            rules?.ok ? toStored(rules.value) : null,
            body?.ok ? toStored(body.value) : null,
            now()
          ),
        ...(uses ? usesOf('item', itemId, uses) : []),
        bump(mine.courseId),
      ]);
      return stopped ?? { ok: true, rev: rev + 1 };
    },

    /** Moves a lesson, or a section with all in it. */
    async moveItem(
      itemId: string,
      to: { parent: string | null; after?: string | null },
      rev: number
    ): Promise<{ ok: true } | Refused<OutlineRefusal>> {
      const mine = await item(itemId);
      if (!mine || mine.deletedAt) return refused('gone');
      const items = await outline(mine.courseId);
      const places = placesOf(items);
      const under = places.under(itemId);
      if (
        to.parent === itemId ||
        to.after === itemId ||
        under.some((one) => one.id === to.parent)
      )
        return refused('into-itself');
      const top = places.line(itemId).length;
      const deep = Math.max(
        1,
        ...under.map((one) => places.line(one.id).length - top + 1)
      );
      const wrong = mayStandIn(items, to.parent, deep);
      if (wrong) return wrong;
      const place = placeIn(items, to.parent, to.after, itemId);
      if (!place) return refused('changed');
      const stopped = await guarded([
        unchanged(mine.courseId, rev),
        ...makeRoom(mine.courseId, place.others),
        db
          .prepare(
            `UPDATE course_items SET parent_id = ?2, position = ?3,
               updated_at = ?4 WHERE id = ?1`
          )
          .bind(itemId, to.parent, place.position, now()),
        bump(mine.courseId),
      ]);
      return stopped ?? { ok: true };
    },

    /**
     * Takes a lesson out of the draft, or a section with all in it. What
     * learners did there stays, and it can be put back.
     */
    async removeItem(
      itemId: string,
      rev: number
    ): Promise<{ ok: true; removed: string[] } | Refused> {
      const mine = await item(itemId);
      if (!mine || mine.deletedAt) return refused('gone');
      const places = placesOf(await outline(mine.courseId));
      const ids = [itemId, ...places.under(itemId).map((one) => one.id)];
      const stopped = await guarded([
        unchanged(mine.courseId, rev),
        db
          .prepare(
            `UPDATE course_items SET deleted_at = ?2, updated_at = ?2
             WHERE deleted_at IS NULL
               AND id IN (SELECT value FROM json_each(?1))`
          )
          .bind(JSON.stringify(ids), now()),
        bump(mine.courseId),
      ]);
      return stopped ?? { ok: true, removed: ids };
    },

    /**
     * Puts a removed item back with what went at the same moment, at the end
     * of the section it was in, or of the course when that's gone.
     */
    async putBackItem(
      itemId: string,
      rev: number
    ): Promise<{ ok: true } | Refused<OutlineRefusal>> {
      const mine = await item(itemId);
      if (!mine?.deletedAt) return refused('gone');
      const items = await outline(mine.courseId);
      const { results: gone } = await db
        .prepare(
          `SELECT ${ITEM_COLUMNS} FROM course_items i
           WHERE i.course_id = ?1 AND i.deleted_at = ?2`
        )
        .bind(mine.courseId, mine.deletedAt)
        .all<ItemRow>();
      const were = placesOf(gone.map(toItem));
      const back = [itemId, ...were.under(itemId).map((one) => one.id)];
      if (items.length + back.length > ITEMS_MAX) return refused('too-many');
      const parent = items.some((one) => one.id === mine.parent)
        ? mine.parent
        : null;
      const top = were.line(itemId).length;
      const deep = Math.max(
        1,
        ...were.under(itemId).map((one) => were.line(one.id).length - top + 1)
      );
      const wrong = mayStandIn(items, parent, deep);
      if (wrong) return wrong;
      const place = placeIn(items, parent, undefined)!;
      const stopped = await guarded([
        unchanged(mine.courseId, rev),
        db
          .prepare(
            `UPDATE course_items SET deleted_at = NULL, updated_at = ?2
             WHERE id IN (SELECT value FROM json_each(?1))`
          )
          .bind(JSON.stringify(back), now()),
        db
          .prepare(
            'UPDATE course_items SET parent_id = ?2, position = ?3 WHERE id = ?1'
          )
          .bind(itemId, parent, place.position),
        bump(mine.courseId),
      ]);
      return stopped ?? { ok: true };
    },

    /** What stands in the way of publishing now, for the screen to list. */
    async checkPublish(
      courseId: string
    ): Promise<({ ok: true } & PublishCheck) | Refused<'gone'>> {
      const draft = await readDraft(courseId);
      if (!draft) return refused('gone');
      const { course: mine, drafted, newest, last, before } = draft;
      const [live, hints, names] = await db.batch([
        db
          .prepare(
            `SELECT ${RELEASE_COLUMNS} FROM courses c
             JOIN course_releases r ON r.id = c.published_release_id
             WHERE c.id = ?1`
          )
          .bind(courseId),
        // Pictures nobody described, and films and sounds with no captions
        // somebody has read.
        db
          .prepare(
            `SELECT i.id AS item,
               (SELECT count(*) FROM json_each(i.body_json, '$.blocks')
                 WHERE value ->> 'type' = 'picture'
                 AND coalesce(value ->> 'alt', '') = '') AS undescribed,
               (SELECT count(*) FROM course_media_uses u
                 JOIN course_media m ON m.id = u.media_id
                 WHERE u.used_by = 'item' AND u.used_id = i.id
                 AND u.version_id = '' AND m.kind IN ('video', 'audio')
                 AND NOT EXISTS (SELECT 1 FROM course_media_tracks t
                   WHERE t.media_id = m.id
                   AND t.kind IN ('captions', 'transcript'))) AS uncaptioned,
               (SELECT count(*) FROM course_media_uses u
                 JOIN course_media_tracks t ON t.media_id = u.media_id
                 WHERE u.used_by = 'item' AND u.used_id = i.id
                 AND u.version_id = '' AND t.kind = 'captions'
                 AND t.source = 'automatic' AND t.checked_at IS NULL)
                 AS unread
             FROM course_items i
             WHERE i.course_id = ?1 AND i.deleted_at IS NULL`
          )
          .bind(courseId),
        db
          .prepare(
            `SELECT id, name FROM course_offers WHERE course_id = ?1
             ORDER BY position, id`
          )
          .bind(courseId),
      ]);
      const release = live.results[0]
        ? toRelease(live.results[0] as unknown as ReleaseRow)
        : null;
      const was = before ?? null;
      const versionsLive = new Map(
        (was?.items ?? []).map((one) => [one.id, one.version])
      );
      return {
        ok: true,
        draftRev: mine.draftRev,
        stops: draft.stops,
        losses: draft.losses,
        changed: last?.draftRev !== mine.draftRev,
        live: release && {
          number: release.number,
          publishedAt: release.publishedAt,
          publishedBy: release.publishedBy,
        },
        items: drafted.map(({ id, title, kind }) => ({ id, title, kind })),
        changes: releaseChanges(was?.items ?? [], drafted, (one) => {
          const now = newest.get(one.id);
          return now?.same !== 1 || now.version !== versionsLive.get(one.id);
        }),
        detailsChanged:
          release !== null &&
          (!was ||
            was.title !== mine.title ||
            was.language !== mine.language ||
            was.timezone !== mine.timezone ||
            toStored(was.rules) !== toStored(mine.rules) ||
            toStored(release.facts) !== toStored(mine.facts)),
        hints: (hints.results as unknown as PublishHints[]).filter(
          (one) => one.undescribed || one.uncaptioned || one.unread
        ),
        offers: names.results as unknown as { id: string; name: string }[],
      };
    },

    /**
     * Puts the draft live, whole. The draft must be the one that was read:
     * a lesson saved meanwhile, or another press a moment sooner, means
     * `changed`, and nothing goes out.
     */
    async publish(courseId: string, input: PublishInput): Promise<Published> {
      const note = input.changeNote?.trim() || null;
      if (note && note.length > 500)
        return refused('bad-value', [{ at: 'changeNote', what: 'too-long' }]);
      const draft = await readDraft(courseId);
      if (!draft) return refused('gone');
      const {
        course: mine,
        drafted,
        newest,
        tiers,
        tiersNow,
        last,
        stops,
        losses,
      } = draft;
      if (mine.state === 'taken_down') return refused('taken-down');
      if (mine.draftRev !== input.draftRev) return refused('changed');
      if (last?.draftRev === mine.draftRev) return refused('nothing-new');
      if (stops.length) return { ok: false, reason: 'not-ready', stops };
      if (losses.length && !input.oldBuyers)
        return { ok: false, reason: 'tier-loses', losses };

      const made = await newVersions(courseId, mine.language, drafted, newest);
      const versionOf = new Map(made.map((one) => [one.item, one.id]));
      const release: Outline = {
        title: mine.title,
        language: mine.language,
        timezone: mine.timezone,
        rules: mine.rules,
        items: drafted.map((one) => ({
          ...one,
          version: versionOf.get(one.id) ?? one.version,
        })),
      };
      const id = newId();
      const at = now();
      const number =
        1 +
        ((await db
          .prepare(
            `SELECT max(release_num) AS n FROM course_releases
             WHERE course_id = ?1`
          )
          .bind(courseId)
          .first<number | null>('n')) ?? 0);
      const list = JSON.stringify(made);
      try {
        await db.batch([
          onlyIf(
            db,
            `EXISTS (SELECT 1 FROM courses c WHERE c.id = ?2
              AND c.draft_rev = ?3 AND c.published_release_id IS ?4
              AND c.state <> 'taken_down' AND c.deleted_at IS NULL
              AND ${OWNED}) AND ${TIERS_OF.replace('?1', '?2')} IS ?5`
          ).bind(
            workspaceId,
            courseId,
            mine.draftRev,
            last?.id ?? null,
            tiersNow
          ),
          // The body is copied inside the database: the draft is still the
          // one that was read, or the first statement stopped it all.
          db
            .prepare(
              `INSERT INTO course_item_versions (id, item_id, version_num, title,
                 body_json, body_hash, language, seconds, created_by, created_at)
               SELECT j.value ->> 'id', i.id, j.value ->> 'number', i.title,
                 coalesce(${PUBLIC_BODY}, '{"v":1}'), j.value ->> 'hash', ?2,
                 j.value ->> 'seconds', ?3, ?4
               FROM json_each(?1) j
               JOIN course_items i ON i.id = j.value ->> 'item'`
            )
            .bind(list, mine.language, input.by, at),
          db
            .prepare(
              `INSERT INTO course_media_uses (used_by, used_id, version_id, block_id, media_id)
               SELECT 'item', u.used_id, j.value ->> 'id', u.block_id, u.media_id
               FROM json_each(?1) j JOIN course_media_uses u
                 ON u.used_by = 'item' AND u.used_id = j.value ->> 'item'
                 AND u.version_id = ''`
            )
            .bind(list),
          // The trailer of what buyers were told, kept as a lesson's film is.
          db
            .prepare(
              `INSERT INTO course_media_uses (used_by, used_id, version_id, block_id, media_id)
               SELECT used_by, used_id, ?2, block_id, media_id
               FROM course_media_uses
               WHERE used_by = 'course' AND used_id = ?1 AND version_id = ''`
            )
            .bind(courseId, id),
          db
            .prepare(
              `INSERT INTO course_releases (id, course_id, release_num, draft_rev,
                 outline_json, facts_json, change_note, notify, published_by, published_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
            )
            .bind(
              id,
              courseId,
              number,
              mine.draftRev,
              toStored(release),
              toStored(mine.facts),
              note,
              input.notify ? 1 : 0,
              input.by,
              at
            ),
          ...(input.oldBuyers === 'keep'
            ? losses.map((loss) =>
                db
                  .prepare(
                    `UPDATE course_offers SET old_buyers_json = ?2,
                       updated_at = ?3 WHERE id = ?1`
                  )
                  .bind(
                    loss.offer,
                    JSON.stringify([
                      ...tiers.find((one) => one.id === loss.offer)!.kept,
                      ...loss.items.map((item) => ({
                        item,
                        bought_before: at,
                      })),
                    ]),
                    at
                  )
              )
            : []),
          // A course closed to new buyers stays closed.
          db
            .prepare(
              `UPDATE courses SET published_release_id = ?2, updated_at = ?3,
                 state = CASE state WHEN 'draft' THEN 'published' ELSE state END
               WHERE id = ?1`
            )
            .bind(courseId, id, at),
        ]);
      } catch (error) {
        // The release's number is one of a kind: of two presses at once, the
        // slower one's batch is undone whole.
        if (stoppedAsChanged(error) || stoppedAsTaken(error))
          return refused('changed');
        throw error;
      }
      return { ok: true, releaseId: id, number, newVersions: made.length };
    },

    /** One lesson's published versions, the newest first. */
    async versions(itemId: string): Promise<VersionLine[]> {
      const { results } = await db
        .prepare(
          `SELECT v.id, v.version_num AS number, v.title, v.seconds,
             v.created_by AS createdBy, v.created_at AS createdAt,
             EXISTS (SELECT 1 FROM course_releases r
               WHERE r.id = c.published_release_id
               AND instr(r.outline_json, v.id) > 0) AS live
           FROM course_item_versions v
           JOIN course_items i ON i.id = v.item_id
           JOIN courses c ON c.id = i.course_id
           WHERE v.item_id = ?2 AND c.deleted_at IS NULL AND ${OWNED}
           ORDER BY v.version_num DESC LIMIT 200`
        )
        .bind(workspaceId, itemId)
        .all<Omit<VersionLine, 'live'> & { live: 0 | 1 }>();
      return results.map((one) => ({ ...one, live: one.live === 1 }));
    },

    /** One of them with its text, right answers too: for the team. */
    async oldVersion(
      itemId: string,
      versionId: string
    ): Promise<(VersionLine & { body: ItemWithBody['body'] }) | null> {
      const line = (await this.versions(itemId)).find(
        (one) => one.id === versionId
      );
      if (!line) return null;
      const body = await db
        .prepare(
          `SELECT body_json AS body FROM course_item_versions WHERE id = ?1`
        )
        .bind(versionId)
        .first<string>('body');
      return { ...line, body: readBody(body) };
    },

    /** What was published and when, the newest first. */
    async releases(
      courseId: string
    ): Promise<
      Pick<
        Release,
        'id' | 'number' | 'changeNote' | 'publishedBy' | 'publishedAt'
      >[]
    > {
      const { results } = await db
        .prepare(
          `SELECT r.id, r.release_num AS number, r.change_note AS changeNote,
             r.published_by AS publishedBy, r.published_at AS publishedAt
           FROM course_releases r JOIN courses c ON c.id = r.course_id
           WHERE r.course_id = ?2 AND c.deleted_at IS NULL AND ${OWNED}
           ORDER BY r.release_num DESC LIMIT 200`
        )
        .bind(workspaceId, courseId)
        .all<
          Pick<
            Release,
            'id' | 'number' | 'changeNote' | 'publishedBy' | 'publishedAt'
          >
        >();
      return results;
    },
  };
}

export type CourseStore = ReturnType<typeof courseStore>;

/**
 * The team takes a course down, or gives it back closed to new buyers. Staff
 * only: the caller has asked isStaff. Null when there is no such course.
 */
export async function takeDownCourse(
  db: D1Database,
  courseId: string,
  down: boolean,
  now = new Date()
): Promise<CourseState | null> {
  const row = await db
    .prepare(
      `UPDATE courses SET updated_at = ?3,
         state = CASE WHEN ?2 THEN 'taken_down'
           WHEN state <> 'taken_down' THEN state
           WHEN published_release_id IS NULL THEN 'draft'
           ELSE 'closed_to_new' END
       WHERE id = ?1 AND deleted_at IS NULL RETURNING state`
    )
    .bind(courseId, down ? 1 : 0, now.toISOString())
    .first<{ state: string }>();
  return row && readState(COURSE_STATES, row.state, 'draft');
}
