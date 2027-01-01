/*
 * The words and shapes a course is written in (docs/COURSES.md). Every JSON
 * column of both databases has a pair here:
 *
 * - `check…` for what a person or an agent sends: anything unknown, missing
 *   or too long is refused, and nothing is dropped without a word.
 * - `read…` for what is stored: it never throws. A word this code doesn't
 *   know, as after going back to an older release of the app, reads as shut,
 *   not done or not finished, never as open.
 *
 * Field names are as they are stored. No imports with code in them: the app,
 * the sites Worker and the tests share it.
 */

/** Words with a later release are known, and refused until then. */
export const RELEASE = 1;

type Stages = Readonly<Record<string, number>>;

export const TEACHING_KINDS = {
  recorded: 1,
  text: 1,
  interactive: 1,
  live_group: 2,
  one_to_one: 2,
  in_person: 2,
  mixed: 2,
} as const satisfies Stages;
export const TEACHER_CONTACTS = {
  none: 1,
  questions: 1,
  work_checked: 1,
  live_tutor: 2,
} as const satisfies Stages;
export const PURPOSES = {
  hobby: 1,
  general_skill: 1,
  career_or_licence: 1,
  school_subject: 1,
  exam_prep: 1,
  wellbeing: 1,
  faith_or_spiritual: 1,
} as const satisfies Stages;
export const LEARNER_AGES = {
  adults: 1,
  '13_and_over': 1,
  under_13_with_parent: 1,
} as const satisfies Stages;
export const SUBJECTS = {
  art_and_craft: 1,
  business: 1,
  cooking: 1,
  design: 1,
  fitness_and_dance: 1,
  games: 1,
  health: 1,
  home_and_garden: 1,
  languages: 1,
  law_and_tax: 1,
  marketing: 1,
  money_and_investing: 1,
  music: 1,
  parenting: 1,
  personal_growth: 1,
  pets: 1,
  photo_and_video: 1,
  religion: 1,
  school_subjects: 1,
  science: 1,
  software: 1,
  teaching: 1,
  travel: 1,
  writing: 1,
  other: 1,
} as const satisfies Stages;
/** The team looks at a course on one of these before it goes on sale. */
export const SUBJECTS_TO_CHECK: readonly string[] = [
  'health',
  'law_and_tax',
  'money_and_investing',
];

export const ITEM_KINDS = {
  section: 1,
  lesson: 1,
  quiz: 1,
  assignment: 1,
  live_session: 2,
  course_ref: 2,
  exam: 3,
  package: 3,
} as const satisfies Stages;
export const BLOCK_KINDS = {
  text: 1,
  video: 1,
  audio: 1,
  pdf: 1,
  file: 1,
  picture: 1,
  embed: 1,
  link: 1,
  checklist: 1,
  code_text: 1,
  callout: 1,
  item_ref: 1,
  question: 1,
  licence_key: 3,
} as const satisfies Stages;
export const QUESTION_KINDS = {
  one_answer: 1,
  several_answers: 1,
  true_false: 1,
  short_text: 1,
  number: 1,
  long_text: 1,
  file: 2,
  order: 3,
  match: 3,
} as const satisfies Stages;
export const AVAILABILITY_KINDS = {
  now: 1,
  after_days: 1,
  on_date: 1,
  after_item: 1,
  passed_item: 1,
  by_hand: 1,
  after_finish: 1,
  in_run: 2,
} as const satisfies Stages;
export const COMPLETION_KINDS = {
  opened: 1,
  marked: 1,
  watched: 1,
  passed: 1,
  sent: 1,
  approved: 1,
  attended: 2,
  posted: 2,
  course_finished: 2,
  attended_or_watched: 2,
  min_minutes: 3,
} as const satisfies Stages;
export const FINISH_KINDS = {
  all_required: 1,
  percent_required: 1,
  named_items: 1,
  none: 1,
  attendance_percent: 2,
  choose_n_of_group: 2,
  grade_at_least: 3,
  min_minutes_total: 3,
  min_days_total: 3,
} as const satisfies Stages;
export const RUN_MODES = { open: 1, dated: 2 } as const satisfies Stages;
export const PRICE_KINDS = {
  free: 1,
  one_time: 1,
  pay_what_you_want: 1,
  fixed_plan: 2,
  bundle: 2,
  membership: 2,
  paid_outside: 2,
  subscription: 3,
  deposit: 3,
  deposit_then_plan: 3,
  plan_dearer_than_full: 3,
  price_on_request: 3,
} as const satisfies Stages;
export const PRICE_WHO = {
  everyone: 1,
  by_link_only: 1,
  owns_product: 2,
  student_or_region: 3,
} as const satisfies Stages;
export const ACCESS_KINDS = {
  no_end: 1,
  length_from_purchase: 1,
  length_from_first_open: 1,
  until_date: 1,
  length_after_run_end: 2,
  length_from_run_start: 2,
  while_member: 2,
} as const satisfies Stages;
export const INCLUDE_KINDS = {
  downloads: 1,
  certificate: 1,
  teacher_feedback: 1,
  group_invite: 1,
  text_only_extra: 1,
  outside_access: 1,
  other_product: 2,
  lesson_questions: 2,
  live_sessions: 2,
  replays: 2,
  one_to_one_calls: 2,
  messages: 2,
  membership_months: 3,
  posted_goods: 3,
  exam_attempts: 3,
  choice_of: 3,
} as const satisfies Stages;
export const REFUND_KINDS = {
  any_reason_days: 1,
  none_for_change_of_mind: 1,
  days_and_max_opened: 1,
  own_words: 1,
  until_run_start: 2,
  less_what_was_used: 3,
  steps_by_date: 3,
} as const satisfies Stages;

export const CLOCKS = [
  'bought',
  'first_opened',
  'run_start',
  'let_in',
] as const;
export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
export const UNITS = ['day', 'month', 'year'] as const;
export const OPENS_KINDS = ['all', 'only', 'except', 'none'] as const;
export const SCHEDULES = ['follow', 'all_at_once'] as const;
export const REFUND_STARTS = [
  'bought',
  'first_opened',
  'run_start',
  'delivered',
] as const;
export const SHOW_ANSWERS = [
  'after_sending',
  'after_passing',
  'never',
] as const;
/** What somebody may send for an assignment. */
export const TASK_ANSWERS = ['text', 'link'] as const;
export const LEVELS = ['beginner', 'intermediate', 'advanced', 'all'] as const;

/*
 * States. A course's: `closed_to_new` stops buying, never learning;
 * `ending` is open through `ends_on`; `taken_down` is the team's.
 */
export const COURSE_STATES = [
  'draft',
  'published',
  'closed_to_new',
  'ending',
  'ended',
  'taken_down',
] as const;
export const SALE_STATES = ['draft', 'on_sale', 'closed'] as const;
export const RUN_STATES = [
  'draft',
  'open',
  'full',
  'running',
  'finished',
  'cancelled',
] as const;
export const CERTIFICATE_STATES = ['on', 'off'] as const;
export const MEDIA_KINDS = [
  'video',
  'audio',
  'pdf',
  'file',
  'picture',
] as const;
export const MEDIA_STATES = [
  'waiting',
  'uploading',
  'processing',
  'ready',
  'failed',
  'replaced',
  'removed',
] as const;
export const CHECK_STATES = ['waiting', 'clear', 'blocked'] as const;
export const TRACK_KINDS = [
  'captions',
  'chapters',
  'transcript',
  'descriptions',
] as const;
export const TRACK_SOURCES = ['automatic', 'uploaded', 'edited'] as const;
export const USED_BY = ['item', 'course', 'certificate', 'attempt'] as const;

/** Why someone may enter. The later ones are read, and not written yet. */
export const ACCESS_SOURCES = {
  order: 1,
  free: 1,
  manual: 1,
  plan: 2,
  membership: 2,
  bundle: 2,
  gift: 2,
  programme: 2,
  seat: 3,
} as const satisfies Stages;
export const HOLD_REASONS = [
  'late_payment',
  'dispute',
  'by_creator',
  'by_team',
] as const;
/** Holds that only Buildbase's answer starts and ends. */
export const BUILDBASE_HOLDS = ['late_payment', 'dispute'] as const;
export const REVOKED_REASONS = [
  'refund',
  'dispute_lost',
  'unpaid',
  'other',
] as const;
export const DONE_HOW = [
  'by_learner',
  'opened',
  'watched',
  'sent',
  'passed',
  'approved',
  'waived',
  'imported',
] as const;
export const ATTEMPT_STATES = [
  'open',
  'sent',
  'needs_review',
  'sent_back',
  'graded',
  'abandoned',
] as const;
export const SEND_KINDS = [
  'welcome',
  'lesson_open',
  'not_started',
  'access_ends',
  'graded',
  'certificate',
  'changed',
] as const;
export const EVENT_KINDS = [
  'entered',
  'lesson_opened',
  'lesson_done',
  'lesson_undone',
  'file_downloaded',
  'quiz_sent',
  'work_graded',
  'work_sent_back',
  'finished',
  'certificate_issued',
  'certificate_ended',
  'access_given',
  'access_ended',
  'access_moved',
  'shut_out',
  'let_back_in',
  'exception_added',
  'exception_removed',
  'joined',
  'reset',
] as const;
export const EVENT_BY = ['learner', 'creator', 'team', 'system'] as const;

export type Clock = (typeof CLOCKS)[number];
export type Weekday = (typeof WEEKDAYS)[number];
export type Unit = (typeof UNITS)[number];
export type Schedule = (typeof SCHEDULES)[number];
export type CourseState = (typeof COURSE_STATES)[number];
export type SaleState = (typeof SALE_STATES)[number];
export type RunState = (typeof RUN_STATES)[number];
export type MediaKind = (typeof MEDIA_KINDS)[number];
export type MediaState = (typeof MEDIA_STATES)[number];
export type CheckState = (typeof CHECK_STATES)[number];
export type TrackKind = (typeof TRACK_KINDS)[number];
export type TrackSource = (typeof TRACK_SOURCES)[number];
export type UsedBy = (typeof USED_BY)[number];
export type AccessSource = keyof typeof ACCESS_SOURCES;
export type HoldReason = (typeof HOLD_REASONS)[number];
export type RevokedReason = (typeof REVOKED_REASONS)[number];
export type DoneHow = (typeof DONE_HOW)[number];
export type AttemptState = (typeof ATTEMPT_STATES)[number];
export type SendKind = (typeof SEND_KINDS)[number];
export type EventKind = (typeof EVENT_KINDS)[number];
export type EventBy = (typeof EVENT_BY)[number];

/** The kinds this release makes. */
export type ItemKind = 'section' | 'lesson' | 'quiz' | 'assignment';
export type PriceKind = 'free' | 'one_time' | 'pay_what_you_want';

/** A word this code doesn't know: shut, never done, never finished. */
export interface Unknown {
  t: 'unknown';
}

export type Availability =
  | { t: 'now' | 'by_hand' | 'after_finish' }
  | {
      t: 'after_days';
      days: number;
      clock: Clock;
      /** `09:00` in the course's time zone; else the clock's own time. */
      at?: string;
      /** The first such day after that day. */
      weekday?: Weekday;
    }
  /** A day in the course's time zone (with `at`), or a moment in UTC. */
  | { t: 'on_date'; date: string; at?: string }
  | { t: 'after_item' | 'passed_item'; item: string }
  | Unknown;

export type Completion =
  | { t: 'opened' | 'marked' | 'passed' | 'sent' | 'approved' }
  /** How much of its video and sound, 50 to 100. */
  | { t: 'watched'; percent: number }
  | Unknown;

export type FinishRule =
  | { t: 'all_required' | 'none' }
  | { t: 'percent_required'; percent: number }
  | { t: 'named_items'; items: string[] }
  | Unknown;

/** course_items.rules_json, and the same in a release. */
export interface ItemRules {
  required: boolean;
  /** Free for anyone to see. */
  preview: boolean;
  /** All must hold. */
  availability: Availability[];
  /** None: the course's, or what fits its kind (completionOf). */
  completion?: Completion;
  /** Shown, never locks. */
  suggested_day?: number;
  label?: string;
  teacher?: string;
}

/** courses.rules_json, and the same in a release. */
export interface CourseRules {
  /** All must hold. */
  finish: FinishRule[];
  /** What the levels of the outline are called: "Week", "Lesson". */
  names: string[];
  /** For lessons that say nothing themselves. */
  completion?: Completion;
}

export interface Option {
  id: string;
  text: string;
  /** A course_media id. */
  picture?: string;
}
export type QuestionKind =
  | 'one_answer'
  | 'several_answers'
  | 'true_false'
  | 'short_text'
  | 'number'
  | 'long_text';
export interface Question {
  id: string;
  type: QuestionKind;
  text: string;
  picture?: string;
  options?: Option[];
  /**
   * one_answer: an option's id; several_answers: their ids; true_false: a
   * yes or no; short_text: the answers taken; number: `{ value, within }`.
   * long_text has none: a person reads it.
   */
  right?: string | string[] | boolean | { value: number; within: number };
  points: number;
  explanation?: string;
  hint?: string;
}

interface OfMedia {
  media: string;
  title?: string;
  /** Whether learners may keep the file. */
  download?: boolean;
}
export type Block = { id: string } & (
  | { type: 'text'; text: string }
  | ({ type: 'video'; allow_skip?: boolean } & OfMedia)
  | ({ type: 'audio' | 'pdf' } & OfMedia)
  | ({ type: 'file'; name?: string } & OfMedia)
  | { type: 'picture'; media: string; alt: string; caption?: string }
  | { type: 'embed'; url: string; title?: string }
  | { type: 'link'; url: string; text: string }
  | { type: 'checklist'; items: { id: string; text: string }[] }
  | { type: 'code_text'; text: string; language?: string }
  | { type: 'callout'; text: string }
  | { type: 'item_ref'; item: string }
  /** Checked at once, never counted. */
  | { type: 'question'; question: Question }
  | { type: 'unknown' }
);

export interface QuizSettings {
  pass_mark_percent?: number;
  /** None: as many as they like. */
  tries?: number;
  show_answers: (typeof SHOW_ANSWERS)[number];
  shuffle: boolean;
}

/** What an assignment takes; none said: both. */
export interface TaskSettings {
  answers: (typeof TASK_ANSWERS)[number][];
}

/** course_items.body_json and course_item_versions.body_json. */
export interface Body {
  blocks: Block[];
  questions: Question[];
  quiz?: QuizSettings;
  /** An assignment's only. */
  task?: TaskSettings;
  /** The team's own, in the draft alone: a publish leaves them out. */
  notes?: string;
}

/** courses.facts_json: what the buyer is told. */
export interface Facts {
  level?: (typeof LEVELS)[number];
  outcomes?: string[];
  who_for?: string;
  not_for?: string;
  prerequisites?: string[];
  materials?: {
    name: string;
    link?: string;
    paid_link?: boolean;
    included?: boolean;
  }[];
  /** `picture` is one of the page's own pictures (`files`). */
  teachers?: { name: string; about?: string; picture?: string }[];
  hours?: string;
  claims?: {
    kind: 'income' | 'health' | 'result';
    text: string;
    /** Never shown: where the creator keeps the proof. */
    proof?: string;
    typical_result?: string;
    date?: string;
  }[];
  notices?: string[];
  approvals?: {
    body: string;
    number?: string;
    link?: string;
    places?: string;
  }[];
  /** A course_media id. */
  trailer_media?: string;
  related_courses?: string[];
  spoken_languages?: string[];
  software_versions?: string;
}

/** course_offers.opens_json: what a tier opens, and when. */
export interface Opens {
  t: (typeof OPENS_KINDS)[number];
  /** Lessons or whole sections. */
  items: string[];
  schedule: Schedule;
}
/** One of course_offers.old_buyers_json. */
export interface OldBuyerItem {
  item: string;
  bought_before: string;
}

export type AccessTerm =
  | { t: 'no_end' }
  | {
      t: 'length_from_purchase' | 'length_from_first_open';
      n: number;
      unit: Unit;
    }
  /** Through that day, in the course's time zone. */
  | { t: 'until_date'; date: string }
  | Unknown;
export interface Include {
  t:
    | 'downloads'
    | 'certificate'
    | 'teacher_feedback'
    | 'group_invite'
    | 'text_only_extra'
    | 'outside_access';
  what?: string;
  /** certificate: which kind, by its id; none is every kind. */
  certificate?: string;
  count?: number;
  /** For people who have it only: never on a sale card. */
  link?: string;
}
export interface RefundRule {
  t:
    | 'any_reason_days'
    | 'none_for_change_of_mind'
    | 'days_and_max_opened'
    | 'own_words';
  days?: number;
  from?: (typeof REFUND_STARTS)[number];
  max_opened_percent?: number;
  words?: string;
}
/** course_offers.terms_json, and its copy in course_access. */
export interface Terms {
  /** Null only in a draft: it can't go on sale like that. */
  access: AccessTerm | null;
  includes: Include[];
  refund: RefundRule[];
  finish_by?: { n: number; unit: Unit; from: 'bought' | 'first_opened' };
  use_rights?: string;
}

/** course_prices.who_json. */
export interface PriceWho {
  /** `unknown`: of a later release. Sold to nobody here. */
  t: 'everyone' | 'by_link_only' | 'unknown';
}

/** course_certificates.design_json. */
export interface CertificateDesign {
  wording?: string;
  /** A course_media id. */
  logo?: string;
  signer?: { name: string; role?: string };
  /** A colour such as #1a5fb4. */
  accent?: string;
  hours?: number;
}

/** One line of a release's outline. */
export interface ReleaseItem {
  id: string;
  parent: string | null;
  kind: ItemKind | 'unknown';
  title: string;
  /** course_item_versions.id; null for a section. */
  version: string | null;
  rules: ItemRules;
  seconds: number | null;
}
/**
 * course_releases.outline_json: everything a learner's page needs to know
 * what's open and what's done, frozen together. In reading order: a section,
 * then all inside it.
 */
export interface Outline {
  title: string;
  language: string;
  timezone: string;
  rules: CourseRules;
  items: ReleaseItem[];
}

/** item_progress.blocks_json. */
export interface BlockMarks {
  /** Checklist lines ticked, by block. */
  ticks: Record<string, string[]>;
  /** Answers to questions inside a lesson, by block. */
  answers: Record<string, Answer>;
}
/** attempt_answers.answer_json. */
export type Answer = string | string[] | boolean | number;
/** attempts.feedback_json. */
export interface Feedback {
  text?: string;
  /** course_media ids: a private video or file reply. */
  media: string[];
}
/** certificates.snapshot_json. Never the learner's name. */
export interface CertificateSnapshot {
  course: string;
  seller: string;
  certificate: string;
  language: string;
  timezone: string;
  design: CertificateDesign;
  score_percent?: number;
}

/* ------------------------------------------------------------ checking */

export type ProblemKind =
  | 'missing'
  | 'unknown-word'
  | 'unknown-field'
  /** Known, and part of a later release. */
  | 'not-yet'
  | 'bad-value'
  | 'too-long'
  | 'too-many'
  | 'twice';
export interface Problem {
  /** Where, as `blocks.2.media`; empty for the whole. */
  at: string;
  what: ProblemKind;
}
export type Checked<T> =
  { ok: true; value: T } | { ok: false; problems: Problem[] };

type Fields = Record<string, unknown>;
const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const ID = /^[a-z0-9-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Whether a text is a real day such as 2027-02-28. */
export function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const at = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value);
}
/** Whether a text is a moment as both databases keep them. */
export function isMoment(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    MOMENT.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}

/** Collects what's wrong while a value is read field by field. */
class Look {
  problems: Problem[] = [];

  say(at: string, what: ProblemKind) {
    this.problems.push({ at, what });
  }

  /** The value's fields; every field it may have is named. */
  fields(value: unknown, at: string, known: readonly string[]): Fields {
    if (!isRecord(value)) {
      this.say(at, value === undefined ? 'missing' : 'bad-value');
      return {};
    }
    for (const name of Object.keys(value))
      if (name !== 'v' && !known.includes(name) && value[name] !== undefined)
        this.say(join(at, name), 'unknown-field');
    if (value.v !== undefined && value.v !== 1)
      this.say(join(at, 'v'), 'unknown-word');
    return value;
  }

  word<Word extends string>(
    value: unknown,
    at: string,
    words: Stages | readonly Word[]
  ): Word | undefined {
    if (typeof value !== 'string') {
      this.say(at, value === undefined ? 'missing' : 'bad-value');
      return undefined;
    }
    if (Array.isArray(words)) {
      if (words.includes(value)) return value as Word;
    } else if (Object.hasOwn(words, value)) {
      if ((words as Stages)[value] <= RELEASE) return value as Word;
      this.say(at, 'not-yet');
      return undefined;
    }
    this.say(at, 'unknown-word');
    return undefined;
  }

  /** Words people wrote: trimmed, never empty. */
  text(value: unknown, at: string, most: number): string {
    if (typeof value !== 'string' || !value.trim()) {
      this.say(
        at,
        value === undefined || value === '' ? 'missing' : 'bad-value'
      );
      return '';
    }
    if (value.length > most) this.say(at, 'too-long');
    return value.trim();
  }

  whole(value: unknown, at: string, least: number, most: number): number {
    if (Number.isSafeInteger(value)) {
      const number = value as number;
      if (number >= least && number <= most) return number;
    }
    this.say(at, value === undefined ? 'missing' : 'bad-value');
    return least;
  }

  yes(value: unknown, at: string): boolean {
    if (typeof value === 'boolean') return value;
    this.say(at, value === undefined ? 'missing' : 'bad-value');
    return false;
  }

  id(value: unknown, at: string): string {
    if (typeof value === 'string' && ID.test(value)) return value;
    this.say(at, value === undefined ? 'missing' : 'bad-value');
    return '';
  }

  address(value: unknown, at: string): string {
    if (typeof value === 'string' && value.length <= 2000)
      try {
        const url = new URL(value);
        if (url.protocol === 'https:' && !url.username && !url.password)
          return url.href;
      } catch {
        // Said below.
      }
    this.say(at, value === undefined ? 'missing' : 'bad-value');
    return '';
  }

  list<T>(
    value: unknown,
    at: string,
    most: number,
    each: (one: unknown, at: string) => T
  ): T[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      this.say(at, 'bad-value');
      return [];
    }
    if (value.length > most) this.say(at, 'too-many');
    return value.slice(0, most).map((one, i) => each(one, join(at, i)));
  }

  /** Says so when two of a list are the same. */
  once(values: readonly string[], at: string) {
    if (new Set(values).size !== values.length) this.say(at, 'twice');
  }

  done<T>(value: T): Checked<T> {
    return this.problems.length
      ? { ok: false, problems: this.problems }
      : { ok: true, value: withoutNothing(value) };
  }
}

const join = (at: string, name: string | number) =>
  at ? `${at}.${name}` : `${name}`;

/** Without fields that hold nothing, so equal things are equal texts. */
function withoutNothing<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutNothing) as T;
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, one]) =>
      one === undefined ? [] : [[name, withoutNothing(one)]]
    )
  ) as T;
}

const without = <T extends object, Name extends keyof T>(
  value: T,
  ...names: Name[]
): Omit<T, Name> =>
  Object.fromEntries(
    Object.entries(value).filter(([name]) => !names.includes(name as Name))
  ) as Omit<T, Name>;

/**
 * A JSON column's text. Always `v` first, so a later shape can be told.
 * Whether it could be read is said of a column, and never kept in it.
 */
export const toStored = (value: object): string =>
  JSON.stringify({
    v: 1,
    ...withoutNothing(without(value as { readable?: boolean }, 'readable')),
  });

/** A JSON column as an object of a shape this code knows, or null. */
function stored(text: unknown): Fields | null {
  if (typeof text !== 'string') return null;
  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) && (value.v === undefined || value.v === 1)
      ? value
      : null;
  } catch {
    return null;
  }
}

/**
 * What a `read…` answered, sent back as it was. One it couldn't read whole
 * is refused: saving it would lose what this code doesn't know.
 */
function asRead(look: Look, value: unknown): unknown {
  if (!isRecord(value) || typeof value.readable !== 'boolean') return value;
  if (!value.readable) look.say('', 'unknown-word');
  return without(value, 'readable');
}

const optional = <T>(value: unknown, read: () => T): T | undefined =>
  value === undefined || value === null ? undefined : read();

/* --------------------------------------------- one rule, as all use it */

function availability(look: Look, value: unknown, at: string): Availability {
  const fields = isRecord(value) ? value : {};
  const t = look.word<string>(fields.t, join(at, 't'), AVAILABILITY_KINDS);
  if (t === 'after_days') {
    look.fields(value, at, ['t', 'days', 'clock', 'at', 'weekday']);
    return {
      t,
      days: look.whole(fields.days, join(at, 'days'), 0, 3650),
      clock:
        look.word<Clock>(fields.clock ?? 'bought', join(at, 'clock'), CLOCKS) ??
        'bought',
      at: optional(fields.at, () => hour(look, fields.at, join(at, 'at'))),
      weekday: optional(fields.weekday, () =>
        look.word<Weekday>(fields.weekday, join(at, 'weekday'), WEEKDAYS)
      ),
    };
  }
  if (t === 'on_date') {
    look.fields(value, at, ['t', 'date', 'at']);
    if (!isDay(fields.date) && !isMoment(fields.date))
      look.say(join(at, 'date'), fields.date ? 'bad-value' : 'missing');
    // A moment already has its hour.
    else if (fields.at !== undefined && !isDay(fields.date))
      look.say(join(at, 'at'), 'bad-value');
    return {
      t,
      date: String(fields.date),
      at: optional(fields.at, () => hour(look, fields.at, join(at, 'at'))),
    };
  }
  if (t === 'after_item' || t === 'passed_item') {
    look.fields(value, at, ['t', 'item']);
    return { t, item: look.id(fields.item, join(at, 'item')) };
  }
  if (t === 'now' || t === 'by_hand' || t === 'after_finish') {
    look.fields(value, at, ['t']);
    return { t };
  }
  return { t: 'unknown' };
}

function hour(look: Look, value: unknown, at: string): string {
  if (typeof value === 'string' && HOUR.test(value)) return value;
  look.say(at, 'bad-value');
  return '00:00';
}

function completion(look: Look, value: unknown, at: string): Completion {
  const fields = isRecord(value) ? value : {};
  const t = look.word<string>(fields.t, join(at, 't'), COMPLETION_KINDS);
  if (t === 'watched') {
    look.fields(value, at, ['t', 'percent']);
    return {
      t,
      percent: look.whole(fields.percent ?? 90, join(at, 'percent'), 50, 100),
    };
  }
  look.fields(value, at, ['t']);
  return t === 'opened' ||
    t === 'marked' ||
    t === 'passed' ||
    t === 'sent' ||
    t === 'approved'
    ? { t }
    : { t: 'unknown' };
}

function finishRule(look: Look, value: unknown, at: string): FinishRule {
  const fields = isRecord(value) ? value : {};
  const t = look.word<string>(fields.t, join(at, 't'), FINISH_KINDS);
  if (t === 'percent_required') {
    look.fields(value, at, ['t', 'percent']);
    return {
      t,
      percent: look.whole(fields.percent, join(at, 'percent'), 1, 100),
    };
  }
  if (t === 'named_items') {
    look.fields(value, at, ['t', 'items']);
    const items = look.list(
      fields.items,
      join(at, 'items'),
      500,
      (one, where) => look.id(one, where)
    );
    if (!items.length) look.say(join(at, 'items'), 'missing');
    look.once(items, join(at, 'items'));
    return { t, items };
  }
  look.fields(value, at, ['t']);
  return t === 'all_required' || t === 'none' ? { t } : { t: 'unknown' };
}

function accessTerm(look: Look, value: unknown, at: string): AccessTerm {
  const fields = isRecord(value) ? value : {};
  const t = look.word<string>(fields.t, join(at, 't'), ACCESS_KINDS);
  if (t === 'length_from_purchase' || t === 'length_from_first_open') {
    look.fields(value, at, ['t', 'n', 'unit']);
    return {
      t,
      n: look.whole(fields.n, join(at, 'n'), 1, 3650),
      unit: look.word<Unit>(fields.unit, join(at, 'unit'), UNITS) ?? 'day',
    };
  }
  if (t === 'until_date') {
    look.fields(value, at, ['t', 'date']);
    if (!isDay(fields.date))
      look.say(join(at, 'date'), fields.date ? 'bad-value' : 'missing');
    return { t, date: String(fields.date) };
  }
  look.fields(value, at, ['t']);
  return t === 'no_end' ? { t } : { t: 'unknown' };
}

/* -------------------------------------------------------- the columns */

/** The most rules one lesson waits for. */
const RULES_MAX = 10;

const ITEM_RULE_FIELDS = [
  'required',
  'preview',
  'availability',
  'completion',
  'suggested_day',
  'label',
  'teacher',
];
/** Fields of a later release. */
const LATER_ITEM_FIELDS = ['due', 'choice_group'];

/** What a lesson or section says about itself, as sent. */
export function checkItemRules(
  value: unknown,
  kind: ItemKind
): Checked<ItemRules> {
  const look = new Look();
  const fields = look.fields(value, '', [
    ...ITEM_RULE_FIELDS,
    ...LATER_ITEM_FIELDS,
  ]);
  for (const later of LATER_ITEM_FIELDS)
    if (fields[later] !== undefined) look.say(later, 'not-yet');
  // A section is done when what's in it is done.
  if (kind === 'section' && fields.completion !== undefined)
    look.say('completion', 'unknown-field');
  return look.done({
    required:
      optional(fields.required, () => look.yes(fields.required, 'required')) ??
      true,
    preview:
      optional(fields.preview, () => look.yes(fields.preview, 'preview')) ??
      false,
    availability: look.list(
      fields.availability,
      'availability',
      RULES_MAX,
      (one, at) => availability(look, one, at)
    ),
    completion: optional(fields.completion, () =>
      completion(look, fields.completion, 'completion')
    ),
    suggested_day: optional(fields.suggested_day, () =>
      look.whole(fields.suggested_day, 'suggested_day', 1, 3650)
    ),
    label: optional(fields.label, () => look.text(fields.label, 'label', 40)),
    teacher: optional(fields.teacher, () =>
      look.text(fields.teacher, 'teacher', 80)
    ),
  });
}

/** What can't be read opens for nobody. */
const SHUT: ItemRules = {
  required: true,
  preview: false,
  availability: [{ t: 'unknown' }],
};

export function readItemRules(text: unknown): ItemRules {
  const fields = stored(text);
  return fields ? itemRulesOf(fields) : { ...SHUT };
}

function itemRulesOf(fields: Fields): ItemRules {
  // A field this code doesn't know may be a rule that shuts it.
  if (
    Object.keys(fields).some(
      (name) => name !== 'v' && !ITEM_RULE_FIELDS.includes(name)
    ) ||
    (fields.availability !== undefined && !Array.isArray(fields.availability))
  )
    return { ...SHUT };
  // One at a time, so one rule that can't be read doesn't hide the others.
  const rules = ((fields.availability as unknown[]) ?? []).map((one) => {
    const look = new Look();
    const rule = availability(look, one, '');
    return look.problems.length ? ({ t: 'unknown' } as const) : rule;
  });
  return withoutNothing({
    required: fields.required !== false,
    preview: fields.preview === true,
    availability: rules,
    completion: readCompletion(fields.completion),
    suggested_day: Number.isSafeInteger(fields.suggested_day)
      ? (fields.suggested_day as number)
      : undefined,
    label: typeof fields.label === 'string' ? fields.label : undefined,
    teacher: typeof fields.teacher === 'string' ? fields.teacher : undefined,
  });
}

function readCompletion(value: unknown): Completion | undefined {
  if (value === undefined) return undefined;
  const look = new Look();
  const rule = completion(look, value, '');
  return look.problems.length ? { t: 'unknown' } : rule;
}

const readFinish = (value: unknown): FinishRule[] =>
  Array.isArray(value)
    ? value.map((one) => {
        const look = new Look();
        const rule = finishRule(look, one, '');
        return look.problems.length ? { t: 'unknown' } : rule;
      })
    : [{ t: 'unknown' }];

export function checkCourseRules(value: unknown): Checked<CourseRules> {
  const look = new Look();
  const fields = look.fields(value, '', ['finish', 'names', 'completion']);
  const finish = look.list(fields.finish, 'finish', RULES_MAX, (one, at) =>
    finishRule(look, one, at)
  );
  if (!finish.length) look.say('finish', 'missing');
  // "Never finishes" beside another rule says two things at once.
  if (finish.length > 1 && finish.some((one) => one.t === 'none'))
    look.say('finish', 'bad-value');
  return look.done({
    finish,
    names: look.list(fields.names, 'names', 3, (one, at) =>
      look.text(one, at, 30)
    ),
    completion: optional(fields.completion, () =>
      completion(look, fields.completion, 'completion')
    ),
  });
}

const courseRulesOf = (fields: Fields | null): CourseRules =>
  withoutNothing({
    finish: readFinish(fields?.finish),
    names: texts(fields?.names),
    completion: readCompletion(fields?.completion),
  });
export const readCourseRules = (text: unknown): CourseRules =>
  courseRulesOf(stored(text));

/** course_certificates.needs_json: an empty list is "the course is finished". */
export function checkNeeds(value: unknown): Checked<FinishRule[]> {
  const look = new Look();
  return look.done(
    look.list(value, '', RULES_MAX, (one, at) => finishRule(look, one, at))
  );
}
export function readNeeds(text: unknown): FinishRule[] {
  try {
    return readFinish(JSON.parse(String(text)));
  } catch {
    return [{ t: 'unknown' }];
  }
}

const texts = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((one): one is string => typeof one === 'string')
    : [];

/* ----------------------------------------------------- a lesson's body */

/** Longer than any lesson, and far under what one row may hold. */
export const BODY_MAX = 500_000;
const TEXT_MAX = 100_000;

function question(look: Look, value: unknown, at: string): Question {
  const fields = look.fields(value, at, [
    'id',
    'type',
    'text',
    'picture',
    'options',
    'right',
    'points',
    'explanation',
    'hint',
  ]);
  const type =
    look.word<QuestionKind>(fields.type, join(at, 'type'), QUESTION_KINDS) ??
    'long_text';
  const choice = type === 'one_answer' || type === 'several_answers';
  if (!choice && fields.options !== undefined)
    look.say(join(at, 'options'), 'unknown-field');
  const options = choice
    ? look.list(fields.options, join(at, 'options'), 20, (one, where) => {
        const option = look.fields(one, where, ['id', 'text', 'picture']);
        return {
          id: look.id(option.id, join(where, 'id')),
          text: look.text(option.text, join(where, 'text'), 500),
          picture: optional(option.picture, () =>
            look.id(option.picture, join(where, 'picture'))
          ),
        };
      })
    : undefined;
  const ids = (options ?? []).map((one) => one.id);
  look.once(ids, join(at, 'options'));
  return {
    id: look.id(fields.id, join(at, 'id')),
    type,
    text: look.text(fields.text, join(at, 'text'), 5000),
    picture: optional(fields.picture, () =>
      look.id(fields.picture, join(at, 'picture'))
    ),
    options,
    right: optional(fields.right, () =>
      rightAnswer(look, type, fields.right, ids, join(at, 'right'))
    ),
    points: look.whole(fields.points ?? 1, join(at, 'points'), 0, 1000),
    explanation: optional(fields.explanation, () =>
      look.text(fields.explanation, join(at, 'explanation'), 2000)
    ),
    hint: optional(fields.hint, () =>
      look.text(fields.hint, join(at, 'hint'), 500)
    ),
  };
}

function rightAnswer(
  look: Look,
  type: QuestionKind,
  value: unknown,
  options: readonly string[],
  at: string
): Question['right'] {
  const bad = () => {
    look.say(at, 'bad-value');
    return undefined;
  };
  switch (type) {
    case 'one_answer':
      return typeof value === 'string' && options.includes(value)
        ? value
        : bad();
    case 'several_answers': {
      const picked = texts(value);
      return picked.length &&
        picked.length === (value as unknown[]).length &&
        new Set(picked).size === picked.length &&
        picked.every((one) => options.includes(one))
        ? picked
        : bad();
    }
    case 'true_false':
      return typeof value === 'boolean' ? value : bad();
    case 'short_text':
      return look.list(value, at, 20, (one, where) =>
        look.text(one, where, 200)
      );
    case 'number': {
      const { value: number, within = 0 } = look.fields(value, at, [
        'value',
        'within',
      ]);
      return typeof number === 'number' &&
        Number.isFinite(number) &&
        typeof within === 'number' &&
        Number.isFinite(within) &&
        within >= 0
        ? { value: number, within }
        : bad();
    }
    case 'long_text':
      return bad();
  }
}

function block(look: Look, value: unknown, at: string): Block {
  const fields = isRecord(value) ? value : {};
  const type = look.word<string>(fields.type, join(at, 'type'), BLOCK_KINDS);
  const id = look.id(fields.id, join(at, 'id'));
  const only = (...known: string[]) =>
    look.fields(value, at, ['id', 'type', ...known]);
  const field = (name: string) => join(at, name);
  const words = (name: string, most: number) =>
    look.text(fields[name], field(name), most);
  const maybe = (name: string, most: number) =>
    optional(fields[name], () => words(name, most));
  const maybeYes = (name: string) =>
    optional(fields[name], () => look.yes(fields[name], field(name)));
  const media = () => ({
    media: look.id(fields.media, field('media')),
    title: maybe('title', 200),
    download: maybeYes('download'),
  });
  switch (type) {
    case 'text':
    case 'callout':
      only('text');
      return { id, type, text: words('text', TEXT_MAX) };
    case 'video':
      only('media', 'title', 'download', 'allow_skip');
      return { id, type, ...media(), allow_skip: maybeYes('allow_skip') };
    case 'audio':
    case 'pdf':
      only('media', 'title', 'download');
      return { id, type, ...media() };
    case 'file':
      only('media', 'title', 'download', 'name');
      return { id, type, ...media(), name: maybe('name', 200) };
    case 'picture':
      only('media', 'alt', 'caption');
      // Empty is right for a picture that says nothing, so it's no slip.
      if (typeof fields.alt !== 'string' || fields.alt.length > 500)
        look.say(
          field('alt'),
          fields.alt === undefined ? 'missing' : 'bad-value'
        );
      return {
        id,
        type,
        media: look.id(fields.media, field('media')),
        alt: String(fields.alt ?? ''),
        caption: maybe('caption', 500),
      };
    case 'embed':
      only('url', 'title');
      return {
        id,
        type,
        url: look.address(fields.url, field('url')),
        title: maybe('title', 200),
      };
    case 'link':
      only('url', 'text');
      return {
        id,
        type,
        url: look.address(fields.url, field('url')),
        text: words('text', 200),
      };
    case 'checklist': {
      only('items');
      const items = look.list(
        fields.items,
        field('items'),
        100,
        (one, where) => {
          const line = look.fields(one, where, ['id', 'text']);
          return {
            id: look.id(line.id, join(where, 'id')),
            text: look.text(line.text, join(where, 'text'), 500),
          };
        }
      );
      if (!items.length) look.say(field('items'), 'missing');
      look.once(
        items.map((one) => one.id),
        field('items')
      );
      return { id, type, items };
    }
    case 'code_text':
      only('text', 'language');
      return {
        id,
        type,
        // As typed: the spaces at the start of a line matter.
        text: (words('text', TEXT_MAX), String(fields.text ?? '')),
        language: maybe('language', 30),
      };
    case 'item_ref':
      only('item');
      return { id, type, item: look.id(fields.item, field('item')) };
    case 'question':
      only('question');
      return {
        id,
        type,
        question: question(look, fields.question, field('question')),
      };
    default:
      return { id, type: 'unknown' };
  }
}

function quizSettings(look: Look, value: unknown, at: string): QuizSettings {
  const fields = look.fields(value, at, [
    'pass_mark_percent',
    'tries',
    'show_answers',
    'shuffle',
    'time_limit_minutes',
    'draw_from_pool',
  ]);
  for (const later of ['time_limit_minutes', 'draw_from_pool'])
    if (fields[later] !== undefined) look.say(join(at, later), 'not-yet');
  return {
    pass_mark_percent: optional(fields.pass_mark_percent, () =>
      look.whole(
        fields.pass_mark_percent,
        join(at, 'pass_mark_percent'),
        1,
        100
      )
    ),
    tries: optional(fields.tries, () =>
      look.whole(fields.tries, join(at, 'tries'), 1, 100)
    ),
    show_answers:
      look.word<QuizSettings['show_answers']>(
        fields.show_answers ?? 'after_sending',
        join(at, 'show_answers'),
        SHOW_ANSWERS
      ) ?? 'never',
    shuffle:
      optional(fields.shuffle, () =>
        look.yes(fields.shuffle, join(at, 'shuffle'))
      ) ?? false,
  };
}

function taskSettings(look: Look, value: unknown, at: string): TaskSettings {
  const fields = look.fields(value, at, ['answers']);
  const answers = look
    .list(
      fields.answers,
      join(at, 'answers'),
      TASK_ANSWERS.length,
      (one, where) =>
        look.word<TaskSettings['answers'][number]>(one, where, TASK_ANSWERS)
    )
    .flatMap((one) => one ?? []);
  if (!answers.length) look.say(join(at, 'answers'), 'missing');
  look.once(answers, join(at, 'answers'));
  return { answers };
}
export const NOTES_MAX = 5000;

/** A lesson's, quiz's or assignment's body as sent. A section has none. */
export function checkBody(value: unknown, kind: ItemKind): Checked<Body> {
  const look = new Look();
  const fields = look.fields(asRead(look, value), '', [
    'blocks',
    'questions',
    'quiz',
    'task',
    'notes',
  ]);
  if (kind === 'section') look.say('', 'unknown-field');
  if (kind !== 'assignment' && fields.task !== undefined)
    look.say('task', 'unknown-field');
  if (kind === 'lesson')
    for (const name of ['questions', 'quiz'])
      if (fields[name] !== undefined && !isEmptyList(fields[name]))
        look.say(name, 'unknown-field');
  const blocks = look.list(fields.blocks, 'blocks', 200, (one, at) =>
    block(look, one, at)
  );
  const questions = look.list(fields.questions, 'questions', 200, (one, at) =>
    question(look, one, at)
  );
  look.once(
    [...blocks, ...questions].map((one) => one.id),
    'blocks'
  );
  const body = withoutNothing({
    blocks,
    questions,
    quiz: optional(fields.quiz, () => quizSettings(look, fields.quiz, 'quiz')),
    task: optional(fields.task, () => taskSettings(look, fields.task, 'task')),
    notes: optional(fields.notes, () =>
      look.text(fields.notes, 'notes', NOTES_MAX)
    ),
  });
  if (JSON.stringify(body).length > BODY_MAX) look.say('', 'too-long');
  return look.done(body);
}

const isEmptyList = (value: unknown) =>
  Array.isArray(value) && value.length === 0;

export const EMPTY_BODY: Body = { blocks: [], questions: [] };

/**
 * A stored body. A block this code can't read stays in its place as
 * `unknown`, for the page to say so; a question it can't read is left out
 * and can't be asked, so `readable` is false and the quiz can't be sent.
 */
export function readBody(text: unknown): Body & { readable: boolean } {
  const fields = stored(text);
  if (!fields) return { ...EMPTY_BODY, readable: text === null };
  let readable = true;
  const blocks = (Array.isArray(fields.blocks) ? fields.blocks : []).map(
    (one, i): Block => {
      const look = new Look();
      const read = block(look, one, '');
      if (!look.problems.length) return withoutNothing(read);
      readable = false;
      return { id: read.id || `unknown-${i}`, type: 'unknown' };
    }
  );
  const questions = (
    Array.isArray(fields.questions) ? fields.questions : []
  ).flatMap((one): Question[] => {
    const look = new Look();
    const read = question(look, one, '');
    if (!look.problems.length) return [withoutNothing(read)];
    readable = false;
    return [];
  });
  const look = new Look();
  const quiz = optional(fields.quiz, () => quizSettings(look, fields.quiz, ''));
  const task = optional(fields.task, () => taskSettings(look, fields.task, ''));
  const notes = optional(fields.notes, () =>
    look.text(fields.notes, '', NOTES_MAX)
  );
  if (look.problems.length) readable = false;
  return withoutNothing({ blocks, questions, quiz, task, notes, readable });
}

/** As a learner may get it: no right answer, no explanation, no notes. */
export function withoutAnswers(body: Body): Body {
  const bare = (one: Question): Question =>
    without(one, 'right', 'explanation');
  return {
    ...without(body, 'notes'),
    blocks: body.blocks.map((one) =>
      one.type === 'question' ? { ...one, question: bare(one.question) } : one
    ),
    questions: body.questions.map(bare),
  };
}

/** Every file a body shows, by block or question. */
export function mediaIn(body: Body): { block: string; media: string }[] {
  const ofQuestion = (id: string, one: Question) =>
    [
      one.picture,
      ...(one.options ?? []).map((option) => option.picture),
    ].flatMap((media) => (media ? [{ block: id, media }] : []));
  const all = [
    ...body.blocks.flatMap((one) =>
      one.type === 'question'
        ? ofQuestion(one.id, one.question)
        : 'media' in one
          ? [{ block: one.id, media: one.media }]
          : []
    ),
    ...body.questions.flatMap((one) => ofQuestion(one.id, one)),
  ];
  // The same picture on two options of one question is one use.
  return [
    ...new Map(all.map((one) => [`${one.block} ${one.media}`, one])).values(),
  ];
}

/* ------------------------------------------------------ what buyers read */

export function checkFacts(value: unknown): Checked<Facts> {
  const look = new Look();
  const fields = look.fields(value, '', [
    'level',
    'outcomes',
    'who_for',
    'not_for',
    'prerequisites',
    'materials',
    'teachers',
    'hours',
    'claims',
    'notices',
    'approvals',
    'trailer_media',
    'related_courses',
    'spoken_languages',
    'software_versions',
  ]);
  const maybe = (from: Fields, at: string, name: string, most: number) =>
    optional(from[name], () => look.text(from[name], join(at, name), most));
  const lines = (name: string, most: number, long: number) =>
    optional(fields[name], () =>
      look.list(fields[name], name, most, (one, at) => look.text(one, at, long))
    );
  const link = (from: Fields, at: string) =>
    optional(from.link, () => look.address(from.link, join(at, 'link')));
  return look.done({
    level: optional(fields.level, () =>
      look.word<(typeof LEVELS)[number]>(fields.level, 'level', LEVELS)
    ),
    outcomes: lines('outcomes', 8, 200),
    who_for: maybe(fields, '', 'who_for', 1000),
    not_for: maybe(fields, '', 'not_for', 1000),
    prerequisites: lines('prerequisites', 20, 200),
    materials: optional(fields.materials, () =>
      look.list(fields.materials, 'materials', 50, (one, at) => {
        const from = look.fields(one, at, [
          'name',
          'link',
          'paid_link',
          'included',
        ]);
        return {
          name: look.text(from.name, join(at, 'name'), 200),
          link: link(from, at),
          paid_link: optional(from.paid_link, () =>
            look.yes(from.paid_link, join(at, 'paid_link'))
          ),
          included: optional(from.included, () =>
            look.yes(from.included, join(at, 'included'))
          ),
        };
      })
    ),
    teachers: optional(fields.teachers, () =>
      look.list(fields.teachers, 'teachers', 20, (one, at) => {
        const from = look.fields(one, at, ['name', 'about', 'picture']);
        return {
          name: look.text(from.name, join(at, 'name'), 100),
          about: maybe(from, at, 'about', 1000),
          picture: maybe(from, at, 'picture', 200),
        };
      })
    ),
    hours: maybe(fields, '', 'hours', 100),
    claims: optional(fields.claims, () =>
      look.list(fields.claims, 'claims', 20, (one, at) => {
        const from = look.fields(one, at, [
          'kind',
          'text',
          'proof',
          'typical_result',
          'date',
        ]);
        return {
          kind:
            look.word<'income' | 'health' | 'result'>(
              from.kind,
              join(at, 'kind'),
              ['income', 'health', 'result']
            ) ?? 'result',
          text: look.text(from.text, join(at, 'text'), 500),
          proof: maybe(from, at, 'proof', 500),
          typical_result: maybe(from, at, 'typical_result', 500),
          date: maybe(from, at, 'date', 40),
        };
      })
    ),
    notices: lines('notices', 10, 500),
    approvals: optional(fields.approvals, () =>
      look.list(fields.approvals, 'approvals', 10, (one, at) => {
        const from = look.fields(one, at, ['body', 'number', 'link', 'places']);
        return {
          body: look.text(from.body, join(at, 'body'), 200),
          number: maybe(from, at, 'number', 100),
          link: link(from, at),
          places: maybe(from, at, 'places', 200),
        };
      })
    ),
    trailer_media: optional(fields.trailer_media, () =>
      look.id(fields.trailer_media, 'trailer_media')
    ),
    related_courses: optional(fields.related_courses, () =>
      look.list(fields.related_courses, 'related_courses', 20, (one, at) =>
        look.id(one, at)
      )
    ),
    spoken_languages: lines('spoken_languages', 20, 35),
    software_versions: maybe(fields, '', 'software_versions', 300),
  });
}

/** Stored facts: any one that can't be read is left out, the rest shown. */
export function readFacts(text: unknown): Facts {
  const fields = stored(text);
  if (!fields) return {};
  return Object.fromEntries(
    Object.entries(fields).flatMap(([name, value]) => {
      if (name === 'v') return [];
      const one = checkFacts({ [name]: value });
      return one.ok ? Object.entries(one.value) : [];
    })
  ) as Facts;
}

/** The facts as anyone may see them: a claim's proof is never shown. */
export const shownFacts = (facts: Facts): Facts =>
  facts.claims
    ? {
        ...facts,
        claims: facts.claims.map((claim) => without(claim, 'proof')),
      }
    : facts;

/* ------------------------------------------------------- what is sold */

export function checkOpens(value: unknown): Checked<Opens> {
  const look = new Look();
  const fields = look.fields(value, '', ['t', 'items', 'schedule']);
  const t =
    look.word<Opens['t']>(fields.t, 't', OPENS_KINDS) ?? ('none' as const);
  const items = look.list(fields.items, 'items', 1000, (one, at) =>
    look.id(one, at)
  );
  look.once(items, 'items');
  const named = t === 'only' || t === 'except';
  if (named && !items.length) look.say('items', 'missing');
  if (!named && items.length) look.say('items', 'unknown-field');
  return look.done({
    t,
    items,
    schedule:
      look.word<Schedule>(fields.schedule ?? 'follow', 'schedule', SCHEDULES) ??
      'follow',
  });
}

/** Any slip in it opens nothing: half a list of "all but these" is too much. */
export function readOpens(text: unknown): Opens {
  const nothing: Opens = { t: 'none', items: [], schedule: 'follow' };
  const fields = stored(text);
  if (!fields) return nothing;
  const read = checkOpens(fields);
  return read.ok ? read.value : nothing;
}

export function checkOldBuyers(value: unknown): Checked<OldBuyerItem[]> {
  const look = new Look();
  return look.done(
    look.list(value, '', 1000, (one, at) => {
      const from = look.fields(one, at, ['item', 'bought_before']);
      if (!isMoment(from.bought_before))
        look.say(join(at, 'bought_before'), 'bad-value');
      return {
        item: look.id(from.item, join(at, 'item')),
        bought_before: String(from.bought_before),
      };
    })
  );
}
export function readOldBuyers(text: unknown): OldBuyerItem[] {
  try {
    const value: unknown = JSON.parse(String(text ?? '[]'));
    return (Array.isArray(value) ? value : []).flatMap((one) => {
      const read = checkOldBuyers([one]);
      return read.ok ? read.value : [];
    });
  } catch {
    return [];
  }
}

export function checkTerms(value: unknown): Checked<Terms> {
  const look = new Look();
  const fields = look.fields(asRead(look, value), '', [
    'access',
    'includes',
    'refund',
    'finish_by',
    'use_rights',
  ]);
  return look.done({
    access:
      optional(fields.access, () =>
        accessTerm(look, fields.access, 'access')
      ) ?? null,
    includes: look.list(fields.includes, 'includes', 30, (one, at) => {
      const from = look.fields(one, at, [
        't',
        'what',
        'certificate',
        'count',
        'link',
      ]);
      const t =
        look.word<Include['t']>(from.t, join(at, 't'), INCLUDE_KINDS) ??
        'text_only_extra';
      if (t === 'text_only_extra' && from.what === undefined)
        look.say(join(at, 'what'), 'missing');
      return {
        t,
        what: optional(from.what, () =>
          look.text(from.what, join(at, 'what'), 300)
        ),
        certificate: optional(from.certificate, () =>
          look.id(from.certificate, join(at, 'certificate'))
        ),
        count: optional(from.count, () =>
          look.whole(from.count, join(at, 'count'), 1, 1000)
        ),
        link: optional(from.link, () =>
          look.address(from.link, join(at, 'link'))
        ),
      };
    }),
    refund: look.list(fields.refund, 'refund', 5, (one, at) => {
      const from = look.fields(one, at, [
        't',
        'days',
        'from',
        'max_opened_percent',
        'words',
      ]);
      const t =
        look.word<RefundRule['t']>(from.t, join(at, 't'), REFUND_KINDS) ??
        'own_words';
      const days = t === 'any_reason_days' || t === 'days_and_max_opened';
      return {
        t,
        days:
          days || from.days !== undefined
            ? look.whole(from.days, join(at, 'days'), 1, 730)
            : undefined,
        from: optional(from.from, () =>
          look.word<(typeof REFUND_STARTS)[number]>(
            from.from,
            join(at, 'from'),
            REFUND_STARTS
          )
        ),
        max_opened_percent:
          t === 'days_and_max_opened' || from.max_opened_percent !== undefined
            ? look.whole(
                from.max_opened_percent,
                join(at, 'max_opened_percent'),
                0,
                100
              )
            : undefined,
        words:
          t === 'own_words' || from.words !== undefined
            ? look.text(from.words, join(at, 'words'), 1000)
            : undefined,
      };
    }),
    finish_by: optional(fields.finish_by, () => {
      const from = look.fields(fields.finish_by, 'finish_by', [
        'n',
        'unit',
        'from',
      ]);
      return {
        n: look.whole(from.n, 'finish_by.n', 1, 3650),
        unit: look.word<Unit>(from.unit, 'finish_by.unit', UNITS) ?? 'day',
        from:
          look.word<'bought' | 'first_opened'>(
            from.from ?? 'bought',
            'finish_by.from',
            ['bought', 'first_opened']
          ) ?? 'bought',
      };
    }),
    use_rights: optional(fields.use_rights, () =>
      look.text(fields.use_rights, 'use_rights', 1000)
    ),
  });
}

/**
 * Stored terms. A length this code can't read is `unknown`, which is shut;
 * extras and refund rules it can't read are left out, so whoever shows them
 * says "ask the seller" when `readable` is false.
 */
export function readTerms(text: unknown): Terms & { readable: boolean } {
  const fields = stored(text);
  const access = (): AccessTerm | null => {
    if (!fields) return { t: 'unknown' };
    if (fields.access === undefined || fields.access === null) return null;
    const look = new Look();
    const term = accessTerm(look, fields.access, '');
    return look.problems.length ? { t: 'unknown' } : term;
  };
  const whole = checkTerms(fields ?? undefined);
  if (whole.ok) return { ...whole.value, readable: true };
  const part = (name: 'includes' | 'refund', value: unknown) => {
    const one = checkTerms({ [name]: [value] });
    return one.ok ? one.value[name] : [];
  };
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  return {
    access: access(),
    includes: list(fields?.includes).flatMap(
      (one) => part('includes', one) as Include[]
    ),
    refund: list(fields?.refund).flatMap(
      (one) => part('refund', one) as RefundRule[]
    ),
    readable: false,
  };
}

/** course_prices.access_json: a length of its own, or none. */
export function checkAccessTerm(value: unknown): Checked<AccessTerm> {
  const look = new Look();
  return look.done(accessTerm(look, value, ''));
}
export function readAccessTerm(text: unknown): AccessTerm | null {
  if (text === null || text === undefined) return null;
  const fields = stored(text);
  const read = fields && checkAccessTerm(fields);
  return read?.ok ? read.value : { t: 'unknown' };
}

export function checkWho(value: unknown): Checked<PriceWho> {
  const look = new Look();
  const fields = look.fields(value, '', ['t']);
  return look.done({
    t:
      look.word<PriceWho['t']>(fields.t, 't', PRICE_WHO) ??
      ('unknown' as const),
  });
}
/** A price for some people only isn't sold to all who have its link. */
export function readWho(text: unknown): PriceWho {
  if (text === null || text === undefined) return { t: 'everyone' };
  const fields = stored(text);
  const read = fields && checkWho(fields);
  return read?.ok ? read.value : { t: 'unknown' };
}

export function checkDesign(value: unknown): Checked<CertificateDesign> {
  const look = new Look();
  const fields = look.fields(value, '', [
    'wording',
    'logo',
    'signer',
    'accent',
    'hours',
  ]);
  if (
    fields.accent !== undefined &&
    !(
      typeof fields.accent === 'string' && /^#[0-9a-f]{6}$/i.test(fields.accent)
    )
  )
    look.say('accent', 'bad-value');
  return look.done({
    wording: optional(fields.wording, () =>
      look.text(fields.wording, 'wording', 500)
    ),
    logo: optional(fields.logo, () => look.id(fields.logo, 'logo')),
    signer: optional(fields.signer, () => {
      const from = look.fields(fields.signer, 'signer', ['name', 'role']);
      return {
        name: look.text(from.name, 'signer.name', 100),
        role: optional(from.role, () =>
          look.text(from.role, 'signer.role', 100)
        ),
      };
    }),
    accent: fields.accent as string | undefined,
    hours: optional(fields.hours, () =>
      look.whole(fields.hours, 'hours', 1, 10_000)
    ),
  });
}
export function readDesign(text: unknown): CertificateDesign {
  const read = checkDesign(stored(text) ?? {});
  return read.ok ? read.value : {};
}

/* ----------------------------------------------------------- a release */

/** A release's outline, or null: then the course can't be shown at all. */
export function readOutline(text: unknown): Outline | null {
  const fields = stored(text);
  if (!fields || !Array.isArray(fields.items)) return null;
  const { title, language, timezone } = fields;
  if (
    typeof title !== 'string' ||
    typeof language !== 'string' ||
    typeof timezone !== 'string'
  )
    return null;
  const items: ReleaseItem[] = [];
  const seen = new Set<string>();
  for (const one of fields.items as unknown[]) {
    if (!isRecord(one) || typeof one.id !== 'string' || seen.has(one.id))
      return null;
    // A section stands before all in it. Without it, its rules, which hold
    // for this one too, can't be known.
    const placed =
      one.parent === null ||
      one.parent === undefined ||
      (typeof one.parent === 'string' && seen.has(one.parent));
    seen.add(one.id);
    const known =
      typeof one.kind === 'string' &&
      Object.hasOwn(ITEM_KINDS, one.kind) &&
      (ITEM_KINDS as Stages)[one.kind] <= RELEASE;
    items.push({
      id: one.id,
      parent: typeof one.parent === 'string' ? one.parent : null,
      kind: known ? (one.kind as ItemKind) : 'unknown',
      title: typeof one.title === 'string' ? one.title : '',
      version: typeof one.version === 'string' ? one.version : null,
      // A kind this code can't show is shut too.
      rules:
        known && placed && isRecord(one.rules)
          ? itemRulesOf(one.rules)
          : { ...SHUT },
      seconds: typeof one.seconds === 'number' ? one.seconds : null,
    });
  }
  return {
    title,
    language,
    timezone,
    rules: courseRulesOf(isRecord(fields.rules) ? fields.rules : null),
    items,
  };
}

/* ------------------------------------------------- what learners write */

/** One answer: a text, some options, a yes or no, or a number. */
export function checkAnswer(value: unknown): Checked<Answer> {
  const look = new Look();
  const good =
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    typeof value === 'string' ||
    (Array.isArray(value) &&
      value.length <= 50 &&
      value.every((one) => typeof one === 'string' && one.length <= 200));
  if (!good) look.say('', value === undefined ? 'missing' : 'bad-value');
  if (typeof value === 'string' && value.length > 50_000)
    look.say('', 'too-long');
  return look.done(value as Answer);
}
export function readAnswer(text: unknown): Answer | null {
  if (typeof text !== 'string') return null;
  try {
    const read = checkAnswer(JSON.parse(text));
    return read.ok ? read.value : null;
  } catch {
    return null;
  }
}

export function readBlockMarks(text: unknown): BlockMarks {
  const fields = stored(text) ?? {};
  const entries = (value: unknown) =>
    Object.entries(isRecord(value) ? value : {});
  return {
    ticks: Object.fromEntries(
      entries(fields.ticks).map(([id, lines]) => [id, texts(lines)])
    ),
    answers: Object.fromEntries(
      entries(fields.answers).flatMap(([id, one]) => {
        const read = checkAnswer(one);
        return read.ok ? [[id, read.value]] : [];
      })
    ),
  };
}

export function checkFeedback(value: unknown): Checked<Feedback> {
  const look = new Look();
  const fields = look.fields(value, '', ['text', 'media']);
  return look.done({
    text: optional(fields.text, () => look.text(fields.text, 'text', 20_000)),
    media: look.list(fields.media, 'media', 10, (one, at) => look.id(one, at)),
  });
}
export function readFeedback(text: unknown): Feedback | null {
  const fields = stored(text);
  const read = fields && checkFeedback(fields);
  return read?.ok ? read.value : null;
}

export function checkSnapshot(value: unknown): Checked<CertificateSnapshot> {
  const look = new Look();
  const fields = look.fields(value, '', [
    'course',
    'seller',
    'certificate',
    'language',
    'timezone',
    'design',
    'score_percent',
  ]);
  const design = checkDesign(fields.design ?? {});
  if (!design.ok) look.say('design', 'bad-value');
  return look.done({
    course: look.text(fields.course, 'course', 100),
    seller: look.text(fields.seller, 'seller', 200),
    certificate: look.text(fields.certificate, 'certificate', 80),
    language: look.text(fields.language, 'language', 35),
    timezone: look.text(fields.timezone, 'timezone', 64),
    design: design.ok ? design.value : {},
    score_percent: optional(fields.score_percent, () =>
      look.whole(fields.score_percent, 'score_percent', 0, 100)
    ),
  });
}
export function readSnapshot(text: unknown): CertificateSnapshot | null {
  const fields = stored(text);
  const read = fields && checkSnapshot(fields);
  return read?.ok ? read.value : null;
}

/* ------------------------------------------------- words on their own */

/** Whether a word is one this release writes. */
export const isWord = (words: Stages, value: unknown): boolean =>
  typeof value === 'string' &&
  Object.hasOwn(words, value) &&
  words[value] <= RELEASE;

/** A stored state, or `fallback` for a word this code doesn't know. */
export const readState = <Word extends string>(
  words: readonly Word[],
  value: unknown,
  fallback: Word
): Word => (words.includes(value as Word) ? (value as Word) : fallback);
