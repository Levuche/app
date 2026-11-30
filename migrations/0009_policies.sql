-- Policies a creator writes in Levuche (#10): Privacy policy, Terms and as
-- many more as they like, each with versions (src/lib/policies.ts). A
-- version is a draft until it's published; then it's frozen, numbered and
-- dated. A page version pins the policy versions it shows, so visitors only
-- ever see a policy version that was published with the page.

-- One policy. What it says, its title and its address are on its versions.
CREATE TABLE policies (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- privacy, terms, refund and notice: at most one each, as the buy button
  -- and forms look for them by kind. other: as many as the creator likes.
  kind TEXT NOT NULL
    CHECK (kind IN ('privacy', 'terms', 'refund', 'notice', 'other')),
  -- Its place in the footer, from 0.
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  -- When the creator removed it. Its versions stay as long as a page
  -- version pins them, so going back to an older page brings it back too.
  removed_at TEXT
);
CREATE INDEX policies_by_site ON policies (site_id) WHERE removed_at IS NULL;
CREATE UNIQUE INDEX policies_one_per_kind ON policies (site_id, kind)
  WHERE kind != 'other' AND removed_at IS NULL;

-- A policy's versions: at most one draft, and the published ones, numbered
-- from 1. A published version never changes (the trigger below).
CREATE TABLE policy_versions (
  id TEXT PRIMARY KEY,
  policy_id TEXT NOT NULL REFERENCES policies (id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
  -- 1, 2, 3… once published; null while a draft.
  number INTEGER CHECK (number IS NULL OR number > 0),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 300),
  -- Its address after the page's handle, such as 'privacy'.
  slug TEXT NOT NULL CHECK (
    slug = lower(slug) AND length(slug) BETWEEN 1 AND 40
    AND slug NOT GLOB '*[^a-z0-9-]*'
  ),
  -- The text, in @levuche/ui's rich text format with headings: plain data
  -- read by PolicyPage, never HTML. 100,000 characters at most.
  body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 100000),
  -- What changed, such as "Added EU visitors".
  note TEXT CHECK (note IS NULL OR length(note) <= 200),
  -- The Buildbase user who published it, and when.
  published_by TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((status = 'draft') = (number IS NULL)),
  CHECK (
    (status = 'draft') = (published_at IS NULL)
    AND (status = 'draft') = (published_by IS NULL)
  )
);
CREATE UNIQUE INDEX policy_versions_number ON policy_versions (policy_id, number)
  WHERE number IS NOT NULL;
CREATE UNIQUE INDEX policy_versions_one_draft ON policy_versions (policy_id)
  WHERE status = 'draft';

-- Published means frozen: "Start a new version" copies it into a draft.
CREATE TRIGGER policy_versions_frozen BEFORE UPDATE ON policy_versions
WHEN OLD.status = 'published' BEGIN
  SELECT RAISE(ABORT, 'A published policy version cannot change');
END;

-- Which version of each policy a page version shows: the pins. Visitors,
-- reports and going back to an older page version all read these.
CREATE TABLE version_policies (
  site_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  policy_id TEXT NOT NULL REFERENCES policies (id) ON DELETE CASCADE,
  policy_version_id TEXT NOT NULL REFERENCES policy_versions (id),
  PRIMARY KEY (site_id, version, policy_id),
  FOREIGN KEY (site_id, version) REFERENCES versions (site_id, number)
    ON DELETE CASCADE
);
CREATE INDEX version_policies_by_policy_version
  ON version_policies (policy_version_id);
