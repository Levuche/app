-- Online courses (docs/COURSES.md): what a creator writes and sells. Who has
-- learned what is in a database of its own (migrations-learning/), so no
-- statement names tables of both.
--
-- What belongs to Buildbase isn't repeated here: no price, payment, refund
-- or place. No buyer's name, email or address either. Kinds and states are
-- words the code checks (src/lib/courses/words.ts), not a CHECK: SQLite
-- can't widen one without making the table again.
CREATE TABLE courses (
  -- Our own ids are lower-case text: a page's addresses are read that way.
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 64 AND id = lower(id)),
  site_id TEXT NOT NULL REFERENCES sites (id),
  -- Who sells it, for good: a site's next seller never sees the last one's
  -- students (the trigger below).
  seller_id TEXT NOT NULL CHECK (length(seller_id) BETWEEN 1 AND 64),
  -- For the creator's own lists; never in a lesson's address.
  slug TEXT NOT NULL CHECK (length(slug) BETWEEN 1 AND 60),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
  summary TEXT CHECK (length(summary) <= 200),
  -- draft, published, closed_to_new, ending, ended, taken_down.
  state TEXT NOT NULL DEFAULT 'draft',
  -- Such as en or pt-BR, and such as Asia/Kolkata: what "opens at 9:00" means.
  language TEXT NOT NULL,
  timezone TEXT NOT NULL,
  subject TEXT NOT NULL,
  purpose TEXT NOT NULL,
  learner_age TEXT NOT NULL,
  age_from INTEGER,
  age_to INTEGER,
  teaching_kind TEXT NOT NULL,
  teacher_contact TEXT NOT NULL,
  -- What the buyer is told, and the defaults, finish rules and level names.
  facts_json TEXT NOT NULL CHECK (json_valid(facts_json)),
  rules_json TEXT NOT NULL CHECK (json_valid(rules_json)),
  -- The last day it's open, in its time zone, while its state is ending.
  ends_on TEXT CHECK (ends_on IS NULL OR length(ends_on) = 10),
  -- Goes up with every change; Publish and outline changes compare it.
  draft_rev INTEGER NOT NULL DEFAULT 0,
  published_release_id TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE UNIQUE INDEX courses_slug ON courses (site_id, seller_id, slug)
  WHERE deleted_at IS NULL;
CREATE TRIGGER courses_owner_fixed BEFORE UPDATE OF site_id, seller_id ON courses
WHEN NEW.site_id IS NOT OLD.site_id OR NEW.seller_id IS NOT OLD.seller_id
BEGIN
  SELECT RAISE(ABORT, 'A course never changes its seller');
END;

-- The outline: one tree for sections, lessons, quizzes and assignments.
CREATE TABLE course_items (
  -- Never used again for another: progress points at it for ever.
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 64 AND id = lower(id)),
  course_id TEXT NOT NULL REFERENCES courses (id),
  -- NULL: at the top. Three levels at most (the code).
  parent_id TEXT,
  -- In steps of 1024, so most moves write one row.
  position INTEGER NOT NULL,
  kind TEXT NOT NULL,
  -- A programme's step is another course.
  ref_course_id TEXT REFERENCES courses (id),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 150),
  -- When it opens, when it's done. A section's hold for all inside it.
  rules_json TEXT NOT NULL CHECK (json_valid(rules_json)),
  -- The draft's blocks or questions, each with an id that stays.
  body_json TEXT CHECK (body_json IS NULL OR json_valid(body_json)),
  -- Its own number, so two teachers can write two lessons at once.
  rev INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  -- Out of the next release; progress stays.
  deleted_at TEXT,
  UNIQUE (course_id, id),
  -- Never inside another course.
  FOREIGN KEY (course_id, parent_id) REFERENCES course_items (course_id, id)
);
CREATE INDEX course_items_tree
  ON course_items (course_id, parent_id, position, id);
CREATE INDEX course_items_ref ON course_items (ref_course_id)
  WHERE ref_course_id IS NOT NULL;

-- A lesson as it was published. Frozen, as policy_versions are.
CREATE TABLE course_item_versions (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES course_items (id),
  version_num INTEGER NOT NULL CHECK (version_num > 0),
  title TEXT NOT NULL,
  body_json TEXT NOT NULL CHECK (json_valid(body_json)),
  -- The same words make no new version.
  body_hash TEXT NOT NULL,
  language TEXT NOT NULL,
  -- How long its main video or sound is.
  seconds INTEGER,
  change_note TEXT CHECK (length(change_note) <= 200),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (item_id, version_num)
);
CREATE TRIGGER course_item_versions_frozen BEFORE UPDATE ON course_item_versions
BEGIN
  SELECT RAISE(ABORT, 'A published lesson version cannot change');
END;

-- One press of Publish. Frozen too.
CREATE TABLE course_releases (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses (id),
  release_num INTEGER NOT NULL CHECK (release_num > 0),
  -- The draft it was made from.
  draft_rev INTEGER NOT NULL,
  -- The whole outline and the course's rules, as learners get them.
  outline_json TEXT NOT NULL CHECK (json_valid(outline_json)),
  -- What buyers were told then: "not as described" is settled by it.
  facts_json TEXT NOT NULL CHECK (json_valid(facts_json)),
  -- What's new, shown to learners.
  change_note TEXT CHECK (length(change_note) <= 500),
  notify INTEGER NOT NULL DEFAULT 0 CHECK (notify IN (0, 1)),
  published_by TEXT NOT NULL,
  published_at TEXT NOT NULL,
  -- Two presses at once: the second one's whole batch fails on it.
  UNIQUE (course_id, release_num)
);
CREATE TRIGGER course_releases_frozen BEFORE UPDATE ON course_releases
BEGIN
  SELECT RAISE(ABORT, 'A published course release cannot change');
END;

-- Who learns together. Each course has one open run; dated groups come later.
CREATE TABLE course_runs (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses (id),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  name TEXT CHECK (length(name) <= 80),
  mode TEXT NOT NULL,
  state TEXT NOT NULL,
  -- NULL: the course's.
  timezone TEXT,
  starts_at TEXT CHECK (starts_at IS NULL OR length(starts_at) = 24),
  ends_at TEXT CHECK (ends_at IS NULL OR length(ends_at) = 24),
  enrol_opens_at TEXT CHECK (enrol_opens_at IS NULL OR length(enrol_opens_at) = 24),
  enrol_closes_at TEXT CHECK (enrol_closes_at IS NULL OR length(enrol_closes_at) = 24),
  -- One number for the group whatever the price, counted from access that
  -- is valid now.
  places INTEGER CHECK (places IS NULL OR places > 0),
  min_places INTEGER,
  after_end_json TEXT CHECK (after_end_json IS NULL OR json_valid(after_end_json)),
  breaks_json TEXT CHECK (breaks_json IS NULL OR json_valid(breaks_json)),
  -- NULL: follows the newest release.
  release_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (course_id, id)
);
CREATE UNIQUE INDEX course_runs_default ON course_runs (course_id)
  WHERE is_default = 1;
CREATE INDEX course_runs_dates ON course_runs (course_id, starts_at);

-- What is sold: a tier. No amount here.
CREATE TABLE course_offers (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses (id),
  position INTEGER NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  description TEXT CHECK (length(description) <= 500),
  -- The one place that says what a tier opens, read live.
  opens_json TEXT NOT NULL CHECK (json_valid(opens_json)),
  -- Lessons taken out of it, kept for people who bought before a date.
  old_buyers_json TEXT CHECK (old_buyers_json IS NULL OR json_valid(old_buyers_json)),
  places INTEGER CHECK (places IS NULL OR places > 0),
  terms_json TEXT NOT NULL CHECK (json_valid(terms_json)),
  -- When it differs from the course.
  teaching_kind TEXT,
  teacher_contact TEXT,
  adds_to_json TEXT CHECK (adds_to_json IS NULL OR json_valid(adds_to_json)),
  -- Goes up with each change; a buyer keeps the terms they bought.
  terms_rev INTEGER NOT NULL DEFAULT 1,
  state TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (course_id, id)
);
CREATE INDEX course_offers_course ON course_offers (course_id, position);

-- How a tier is paid. One row is one Buildbase variant.
CREATE TABLE course_prices (
  id TEXT PRIMARY KEY,
  -- Here so that the tier and the group are always of one course (the two
  -- keys below).
  course_id TEXT NOT NULL,
  offer_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  site_id TEXT NOT NULL REFERENCES sites (id),
  -- When two are of one kind: "Member", "Supporter".
  name TEXT CHECK (length(name) <= 60),
  kind TEXT NOT NULL,
  -- When it gives another length than the tier.
  access_json TEXT CHECK (access_json IS NULL OR json_valid(access_json)),
  -- Buildbase's; NULL until first put on sale.
  item_id TEXT CHECK (length(item_id) BETWEEN 1 AND 64),
  variant_id TEXT CHECK (length(variant_id) BETWEEN 1 AND 64),
  who_json TEXT CHECK (who_json IS NULL OR json_valid(who_json)),
  position INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (course_id, offer_id) REFERENCES course_offers (course_id, id),
  FOREIGN KEY (course_id, run_id) REFERENCES course_runs (course_id, id)
);
CREATE INDEX course_prices_course ON course_prices (course_id, offer_id, position);
CREATE UNIQUE INDEX course_prices_variant
  ON course_prices (offer_id, run_id, item_id, variant_id)
  WHERE variant_id IS NOT NULL;
CREATE INDEX course_prices_item ON course_prices (item_id, variant_id);
-- A membership opens many courses; anything else is sold in one place only.
CREATE UNIQUE INDEX course_prices_sold_once ON course_prices (item_id, variant_id)
  WHERE variant_id IS NOT NULL AND kind NOT IN ('membership', 'bundle');

-- The kinds of certificate a course gives.
CREATE TABLE course_certificates (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses (id),
  position INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  -- Finish rules of its own; an empty list: when the course is finished.
  needs_json TEXT NOT NULL CHECK (json_valid(needs_json)),
  design_json TEXT NOT NULL CHECK (json_valid(design_json)),
  design_rev INTEGER NOT NULL DEFAULT 1,
  valid_months INTEGER,
  state TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX course_certificates_course ON course_certificates (course_id, position);

-- Video, sound, PDFs, files and pictures inside lessons. Private, and apart
-- from `files`: those have public addresses, and the sweep removes them.
CREATE TABLE course_media (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 64 AND id = lower(id)),
  site_id TEXT NOT NULL REFERENCES sites (id),
  -- As a course's: a site's next seller never sees the last one's files.
  seller_id TEXT NOT NULL CHECK (length(seller_id) BETWEEN 1 AND 64),
  kind TEXT NOT NULL,
  -- waiting, uploading, processing, ready, failed, replaced, removed.
  state TEXT NOT NULL,
  fail_reason TEXT,
  -- r2 (key course-files/...), or the video host.
  store TEXT NOT NULL,
  store_key TEXT NOT NULL,
  playback_key TEXT,
  file_name TEXT NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
  mime TEXT,
  bytes INTEGER,
  sha256 TEXT,
  seconds INTEGER,
  width INTEGER,
  height INTEGER,
  poster_seconds INTEGER,
  -- waiting, clear, blocked: looked at for malware.
  check_state TEXT NOT NULL DEFAULT 'waiting',
  replaced_by TEXT,
  last_opened_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX course_media_site ON course_media (site_id, kind, created_at);
CREATE UNIQUE INDEX course_media_store ON course_media (store, store_key);
-- What is still to be deleted at its store.
CREATE INDEX course_media_removed ON course_media (deleted_at)
  WHERE deleted_at IS NOT NULL;

-- Captions, chapters and transcripts.
CREATE TABLE course_media_tracks (
  id TEXT PRIMARY KEY,
  media_id TEXT NOT NULL REFERENCES course_media (id),
  kind TEXT NOT NULL,
  language TEXT NOT NULL,
  -- automatic, uploaded, edited.
  source TEXT NOT NULL,
  -- "Check your captions" is done, and who did it.
  checked_at TEXT,
  checked_by TEXT,
  store_key TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  UNIQUE (media_id, kind, language)
);

-- Who shows which file: whether someone may have it, and whether it can go.
CREATE TABLE course_media_uses (
  -- item, course (the trailer), certificate (a logo), attempt (a reply).
  used_by TEXT NOT NULL,
  used_id TEXT NOT NULL,
  -- '': the draft. A lesson's published version, or for a trailer the
  -- release; 'given' for a logo on certificates people have.
  version_id TEXT NOT NULL DEFAULT '',
  block_id TEXT NOT NULL DEFAULT '',
  media_id TEXT NOT NULL REFERENCES course_media (id),
  PRIMARY KEY (used_by, used_id, version_id, block_id, media_id)
) WITHOUT ROWID;
CREATE INDEX course_media_uses_media ON course_media_uses (media_id);
-- A learner opening a lesson knows only its published version.
CREATE INDEX course_media_uses_version ON course_media_uses (version_id)
  WHERE version_id <> '';
