-- Who learns what (docs/COURSES.md): a database of its own, bound as
-- LEARNING_DB. It grows with every lesson watched, so it stays apart from
-- the pages, and no statement or batch names tables of both databases.
-- Ids of courses, lessons and films point at the other one, without keys.
--
-- No name, email, address or network address of a learner is here in the
-- clear. An email is a keyed hash. The one name we keep, on a certificate,
-- is typed by the learner, sealed, and erased when they ask.

-- One person at one seller. Not the buyer, and not an email.
CREATE TABLE learners (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL CHECK (length(seller_id) BETWEEN 1 AND 64),
  -- A child's place under the parent who bought; not used at launch.
  managed_by TEXT REFERENCES learners (id),
  -- For dates in emails and "opens at 9:00".
  language TEXT,
  timezone TEXT,
  -- What others may see: nothing until the learner says so.
  sharing_json TEXT CHECK (sharing_json IS NULL OR json_valid(sharing_json)),
  -- Asked for no more lesson reminders.
  reminders_off_at TEXT,
  -- Two records found to be one person.
  merged_into TEXT REFERENCES learners (id),
  created_at TEXT NOT NULL
);
CREATE INDEX learners_merged ON learners (merged_into) WHERE merged_into IS NOT NULL;
CREATE INDEX learners_managed ON learners (managed_by) WHERE managed_by IS NOT NULL;
CREATE INDEX learners_seller ON learners (seller_id, created_at);

-- How we recognise them: email (keyed hash), user or order (Buildbase ids).
CREATE TABLE learner_identities (
  seller_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  value_key TEXT NOT NULL CHECK (length(value_key) BETWEEN 1 AND 100),
  learner_id TEXT NOT NULL REFERENCES learners (id),
  -- Which secret made the hash, so it can be changed.
  key_version INTEGER,
  -- An email counts only once it's proved: anyone can type another
  -- person's at a checkout.
  verified_at TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (seller_id, kind, value_key)
) WITHOUT ROWID;
CREATE INDEX learner_identities_learner ON learner_identities (learner_id);

-- One pass of one person through one course.
CREATE TABLE enrolments (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  learner_id TEXT NOT NULL REFERENCES learners (id),
  pass_no INTEGER NOT NULL DEFAULT 1,
  picks_json TEXT CHECK (picks_json IS NULL OR json_valid(picks_json)),
  is_current INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
  -- Their own day 0, for lessons that open later.
  clock_at TEXT NOT NULL CHECK (length(clock_at) = 24),
  finish_by TEXT CHECK (finish_by IS NULL OR length(finish_by) = 24),
  first_opened_at TEXT CHECK (first_opened_at IS NULL OR length(first_opened_at) = 24),
  last_active_at TEXT,
  last_item_id TEXT,
  -- Counted again from rows, never plus one, and from which release.
  required_count INTEGER NOT NULL DEFAULT 0,
  done_count INTEGER NOT NULL DEFAULT 0,
  counted_release_id TEXT,
  -- Stays when lessons are added later.
  finished_at TEXT,
  finished_release_id TEXT,
  -- Joined into another pass; not a retake.
  merged_into TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (run_id, learner_id, pass_no)
);
CREATE UNIQUE INDEX enrolments_current ON enrolments (run_id, learner_id)
  WHERE is_current = 1;
CREATE INDEX enrolments_learner ON enrolments (learner_id, course_id);
CREATE INDEX enrolments_seen ON enrolments (course_id, last_active_at, id);
-- Counted again after a publish, a few hundred at a time.
CREATE INDEX enrolments_course ON enrolments (course_id, id);
CREATE INDEX enrolments_new ON enrolments (course_id, created_at, id)
  WHERE first_opened_at IS NULL;

-- Why someone may enter. Several can hold at once, and one is enough.
CREATE TABLE course_access (
  id TEXT PRIMARY KEY,
  learner_id TEXT NOT NULL REFERENCES learners (id),
  site_id TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  -- The group they joined.
  run_id TEXT NOT NULL,
  -- order, free, manual; plan, membership, bundle, gift, programme, seat.
  source TEXT NOT NULL,
  -- Buildbase's grant; for manual an id of our own.
  source_id TEXT NOT NULL,
  -- To find the rows of a buyer who is refunded or erased.
  order_id TEXT,
  offer_id TEXT,
  terms_rev INTEGER,
  -- Both copied as proof of the sale. Entry reads the offer itself.
  opens_json TEXT NOT NULL CHECK (json_valid(opens_json)),
  terms_json TEXT NOT NULL CHECK (json_valid(terms_json)),
  -- When Buildbase says it was bought, never when this row was written.
  starts_at TEXT NOT NULL CHECK (length(starts_at) = 24),
  -- NULL: no end date, or one that waits for the first visit (terms_json).
  ends_at TEXT CHECK (ends_at IS NULL OR length(ends_at) = 24),
  -- Only what Buildbase says: refund, dispute_lost, unpaid.
  revoked_at TEXT,
  revoked_reason TEXT,
  given_by TEXT,
  note TEXT CHECK (length(note) <= 300),
  -- When the read that Buildbase last confirmed it in began.
  checked_at TEXT NOT NULL CHECK (length(checked_at) = 24),
  created_at TEXT NOT NULL,
  UNIQUE (source, source_id, learner_id, course_id, run_id)
);
-- One sale, one person: a claimed gift moves.
CREATE UNIQUE INDEX course_access_one_sale ON course_access (source_id, course_id)
  WHERE source NOT IN ('seat', 'membership', 'bundle');
CREATE UNIQUE INDEX course_access_one_holder
  ON course_access (source, source_id, course_id, run_id) WHERE source <> 'seat';
CREATE INDEX course_access_course ON course_access (course_id, run_id)
  WHERE revoked_at IS NULL;
CREATE INDEX course_access_ends ON course_access (ends_at)
  WHERE revoked_at IS NULL AND ends_at IS NOT NULL;
CREATE INDEX course_access_learner ON course_access (learner_id, course_id, run_id);
CREATE INDEX course_access_order ON course_access (order_id);
CREATE INDEX course_access_recheck ON course_access (checked_at)
  WHERE revoked_at IS NULL;

-- Shut for now, and why. Several at once, each ends alone, and rows stay.
CREATE TABLE access_holds (
  access_id TEXT NOT NULL REFERENCES course_access (id),
  -- late_payment, dispute, by_creator, by_team.
  reason TEXT NOT NULL,
  from_at TEXT NOT NULL CHECK (length(from_at) = 24),
  to_at TEXT CHECK (to_at IS NULL OR length(to_at) = 24),
  made_by TEXT,
  PRIMARY KEY (access_id, reason, from_at)
) WITHOUT ROWID;
CREATE UNIQUE INDEX access_holds_open ON access_holds (access_id, reason)
  WHERE to_at IS NULL;

-- One learner's own rule: open a lesson now, more tries, no need to do it.
CREATE TABLE course_exceptions (
  id TEXT PRIMARY KEY,
  enrolment_id TEXT NOT NULL REFERENCES enrolments (id),
  -- NULL: the whole course.
  item_id TEXT,
  opens_at TEXT CHECK (opens_at IS NULL OR length(opens_at) = 24),
  due_at TEXT CHECK (due_at IS NULL OR length(due_at) = 24),
  extra_tries INTEGER CHECK (extra_tries IS NULL OR extra_tries > 0),
  extra_time_percent INTEGER,
  waived INTEGER NOT NULL DEFAULT 0 CHECK (waived IN (0, 1)),
  reason TEXT,
  made_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX course_exceptions_enrolment ON course_exceptions (enrolment_id);

-- No row: not opened.
CREATE TABLE item_progress (
  enrolment_id TEXT NOT NULL REFERENCES enrolments (id),
  item_id TEXT NOT NULL,
  -- Last opened.
  version_id TEXT,
  first_opened_at TEXT NOT NULL,
  active_seconds INTEGER NOT NULL DEFAULT 0,
  -- Ticks and answers inside a lesson.
  blocks_json TEXT CHECK (blocks_json IS NULL OR json_valid(blocks_json)),
  done_at TEXT,
  done_version_id TEXT,
  -- by_learner, opened, watched, sent, passed, approved, waived, imported.
  done_how TEXT,
  -- NULL: nothing to pass. Done and passed are two facts.
  passed INTEGER CHECK (passed IN (0, 1)),
  -- 0 to 10000: 0.00% to 100.00%.
  best_score_bp INTEGER CHECK (best_score_bp IS NULL OR best_score_bp BETWEEN 0 AND 10000),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (enrolment_id, item_id)
) WITHOUT ROWID;

-- One film for one learner: a replaced film starts a row of its own.
CREATE TABLE play_progress (
  enrolment_id TEXT NOT NULL REFERENCES enrolments (id),
  item_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  -- Where to go on.
  position_seconds INTEGER NOT NULL DEFAULT 0,
  -- Different seconds watched; replays don't count twice.
  watched_seconds INTEGER NOT NULL DEFAULT 0,
  -- One bit for each 5 seconds: 90 bytes an hour.
  watched_blocks BLOB,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (enrolment_id, item_id, media_id)
) WITHOUT ROWID;

-- Facts that matter, not every few seconds. Only ever added to.
CREATE TABLE learning_events (
  id TEXT PRIMARY KEY,
  enrolment_id TEXT,
  access_id TEXT,
  item_id TEXT,
  kind TEXT NOT NULL,
  -- learner, creator, team, system.
  by_kind TEXT NOT NULL,
  by_id TEXT,
  reason TEXT,
  data_json TEXT CHECK (data_json IS NULL OR json_valid(data_json)),
  device_label TEXT,
  happened_at TEXT NOT NULL
);
CREATE INDEX learning_events_enrolment ON learning_events (enrolment_id, happened_at);
CREATE INDEX learning_events_access ON learning_events (access_id)
  WHERE access_id IS NOT NULL;
CREATE TRIGGER learning_events_no_update BEFORE UPDATE ON learning_events
BEGIN
  SELECT RAISE(ABORT, 'learning_events are insert-only');
END;

-- One try at a quiz or an assignment.
CREATE TABLE attempts (
  id TEXT PRIMARY KEY,
  enrolment_id TEXT NOT NULL REFERENCES enrolments (id),
  course_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  -- The questions as they were.
  version_id TEXT NOT NULL,
  try_no INTEGER NOT NULL CHECK (try_no > 0),
  -- open, sent, needs_review, sent_back, graded, abandoned.
  state TEXT NOT NULL,
  started_at TEXT NOT NULL,
  deadline_at TEXT,
  sent_at TEXT,
  graded_at TEXT,
  points INTEGER,
  points_max INTEGER,
  pass_mark_bp INTEGER,
  score_bp INTEGER,
  passed INTEGER CHECK (passed IN (0, 1)),
  drawn_json TEXT CHECK (drawn_json IS NULL OR json_valid(drawn_json)),
  graded_by TEXT,
  feedback_json TEXT CHECK (feedback_json IS NULL OR json_valid(feedback_json)),
  UNIQUE (enrolment_id, item_id, try_no)
);
CREATE INDEX attempts_waiting ON attempts (course_id, sent_at, id)
  WHERE state = 'needs_review';
CREATE UNIQUE INDEX attempts_open ON attempts (enrolment_id, item_id)
  WHERE state = 'open';

CREATE TABLE attempt_answers (
  attempt_id TEXT NOT NULL REFERENCES attempts (id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  answer_json TEXT CHECK (answer_json IS NULL OR json_valid(answer_json)),
  is_right INTEGER CHECK (is_right IN (0, 1)),
  points INTEGER,
  points_max INTEGER,
  comment TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (attempt_id, question_id)
) WITHOUT ROWID;

CREATE TABLE certificates (
  id TEXT PRIMARY KEY,
  -- On the certificate and in the address of its check page.
  code TEXT NOT NULL UNIQUE,
  enrolment_id TEXT NOT NULL REFERENCES enrolments (id),
  -- Which kind: course_certificates in the other database.
  certificate_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  release_id TEXT NOT NULL,
  name_sealed TEXT,
  name_public INTEGER NOT NULL DEFAULT 0 CHECK (name_public IN (0, 1)),
  -- Course, seller, hours, score and words as issued. Never a name.
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  issued_at TEXT NOT NULL,
  expires_at TEXT,
  ended_at TEXT,
  ended_reason TEXT,
  replaced_by TEXT
);
CREATE INDEX certificates_enrolment ON certificates (enrolment_id);
CREATE UNIQUE INDEX certificates_one ON certificates (enrolment_id, certificate_id)
  WHERE ended_at IS NULL;
-- What was issued stays as it was; only its name and its end can change.
CREATE TRIGGER certificates_frozen BEFORE UPDATE OF id, code, enrolment_id,
  certificate_id, course_id, release_id, snapshot_json, issued_at ON certificates
BEGIN
  SELECT RAISE(ABORT, 'An issued certificate cannot change');
END;

-- One row for each email, written before it goes: never twice.
CREATE TABLE course_sends (
  enrolment_id TEXT NOT NULL REFERENCES enrolments (id),
  -- welcome, lesson_open, not_started, access_ends, graded, certificate, changed.
  kind TEXT NOT NULL,
  -- A lesson, a release or a date.
  about TEXT NOT NULL DEFAULT '',
  due_at TEXT NOT NULL CHECK (length(due_at) = 24),
  tries INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT,
  skipped_reason TEXT,
  PRIMARY KEY (enrolment_id, kind, about)
) WITHOUT ROWID;
CREATE INDEX course_sends_due ON course_sends (due_at)
  WHERE sent_at IS NULL AND skipped_reason IS NULL;

-- Who is playing now: at most two at once, and the oldest stops.
CREATE TABLE play_sessions (
  id TEXT PRIMARY KEY,
  enrolment_id TEXT NOT NULL REFERENCES enrolments (id),
  item_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  seen_at TEXT NOT NULL,
  device_label TEXT,
  ended_reason TEXT
);
CREATE INDEX play_sessions_live ON play_sessions (enrolment_id, seen_at);
CREATE INDEX play_sessions_old ON play_sessions (seen_at);

-- What each site stores and plays in a month: limits and the cost alarm.
CREATE TABLE video_use_months (
  site_id TEXT NOT NULL,
  month TEXT NOT NULL CHECK (length(month) = 7),
  stored_seconds INTEGER NOT NULL DEFAULT 0,
  played_seconds INTEGER NOT NULL DEFAULT 0,
  warned_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (site_id, month)
) WITHOUT ROWID;
