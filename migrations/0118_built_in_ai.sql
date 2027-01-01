-- The AI built into the editor (docs/BUILT-IN-AI.md): which AIs take the
-- requests and how many each, what each request cost, and the page as it was
-- before the last one. Never what a person asked, nor what the AI answered.

-- One row an AI. `weight` is its share of the requests: 33, 33 and 33 is a
-- third each, 50 and 50 is half each, 0 is none.
CREATE TABLE ai_providers (
  id TEXT PRIMARY KEY CHECK (id IN ('cloudflare', 'haiku', 'luna')),
  weight INTEGER NOT NULL CHECK (weight BETWEEN 0 AND 100),
  -- Left alone until then, after it couldn't answer: its requests go to
  -- another one meanwhile.
  resting_until TEXT,
  resting_for TEXT CHECK (
    resting_for IS NULL OR
    resting_for IN ('credit', 'busy', 'gone', 'refused', 'error')
  )
);
INSERT INTO ai_providers (id, weight) VALUES
  ('cloudflare', 33), ('haiku', 33), ('luna', 33);

-- One row: what the Levuche team set for all of them.
CREATE TABLE ai_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  -- Who sees the box in the editor. The team only until the privacy page
  -- names the AI companies.
  open_to TEXT NOT NULL DEFAULT 'team' CHECK (open_to IN ('team', 'everyone')),
  -- The most all of them may cost in a calendar month, in US cents.
  month_cap_cents INTEGER NOT NULL DEFAULT 2000
    CHECK (month_cap_cents BETWEEN 0 AND 100000),
  -- The split is counted from here, so new shares start from zero.
  split_since TEXT NOT NULL,
  changed_by TEXT CHECK (changed_by IS NULL OR length(changed_by) <= 200),
  changed_at TEXT
);
INSERT INTO ai_settings (id, split_since)
  VALUES (1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

-- One row a request: numbers only.
CREATE TABLE ai_requests (
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  page_id TEXT NOT NULL,
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 200),
  -- The AI whose turn it was, and the one that answered: another one when
  -- the first couldn't.
  turn_of TEXT NOT NULL,
  provider TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'running' CHECK (
    state IN ('running', 'done', 'partly', 'failed', 'stopped')
  ),
  -- Why it failed, in a word.
  problem TEXT CHECK (problem IS NULL OR length(problem) <= 40),
  sections_added INTEGER NOT NULL DEFAULT 0,
  changes INTEGER NOT NULL DEFAULT 0,
  -- Changes our own checks turned down, which the AI then had to fix.
  turned_down INTEGER NOT NULL DEFAULT 0,
  rounds INTEGER NOT NULL DEFAULT 0,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_cached INTEGER NOT NULL DEFAULT 0,
  tokens_kept INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  -- In millionths of a US dollar, at the AI's own price.
  cost_micros INTEGER NOT NULL DEFAULT 0,
  ms INTEGER NOT NULL DEFAULT 0,
  -- What the person thought: 1 good, -1 not good.
  rating INTEGER CHECK (rating IS NULL OR rating IN (-1, 1)),
  -- When they pressed Stop: nothing is changed after it.
  stop_at TEXT,
  undone_at TEXT,
  made_at TEXT NOT NULL
);
CREATE INDEX ai_requests_by_time ON ai_requests (made_at);
CREATE INDEX ai_requests_by_person ON ai_requests (user_id, made_at);
CREATE INDEX ai_requests_by_site ON ai_requests (site_id, made_at);

-- A page as it was before its last request, for Undo. One a page; the next
-- request takes its place.
CREATE TABLE ai_undo (
  page_id TEXT PRIMARY KEY REFERENCES pages (id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  request_id TEXT NOT NULL CHECK (length(request_id) = 36),
  page TEXT NOT NULL CHECK (json_valid(page)),
  -- The draft's own time once the AI was done: a change after it means Undo
  -- would lose someone's work.
  draft_after TEXT,
  made_at TEXT NOT NULL
);
CREATE INDEX ai_undo_by_site ON ai_undo (site_id);
