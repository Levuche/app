-- The Levuche team's lead dashboard, phase 1 (owner's plan, 10 Dec 2026):
-- every creator the team researches, builds a showcase for and messages
-- becomes one lead, with its social accounts and its history, so nobody
-- is researched or messaged twice. Staff only (isStaff): no creator role
-- reaches these tables, and nothing here is ever shown on a creator page.
--
-- Only what creators show in public is kept (their name as they show it,
-- their public handles, follower counts and a business email they list
-- themselves), and a lead is deleted when the creator asks. People on the
-- team are kept as Buildbase user ids only.

-- One row per research request: the brief in the team member's words.
CREATE TABLE research_batches (
  id TEXT PRIMARY KEY,
  brief TEXT NOT NULL CHECK (length(brief) BETWEEN 3 AND 2000),
  created_by TEXT NOT NULL,
  created_via TEXT NOT NULL CHECK (created_via IN ('person', 'agent')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX research_batches_by_time ON research_batches (created_at);

CREATE TABLE leads (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  niche TEXT CHECK (niche IS NULL OR length(niche) <= 120),
  language TEXT CHECK (language IS NULL OR length(language) <= 60),
  country TEXT CHECK (country IS NULL OR length(country) <= 60),
  status TEXT NOT NULL DEFAULT 'researched' CHECK (status IN (
    'researched', 'qualified', 'rejected', 'page_created', 'page_ready',
    'showcase_ready', 'messaged', 'replied', 'claimed', 'on_hold',
    'not_reachable', 'declined', 'expired', 'do_not_contact'
  )),
  -- Required for rejected, on_hold and do_not_contact (checked by the app
  -- and here, so no write can skip it).
  status_reason TEXT CHECK (status_reason IS NULL OR length(status_reason) <= 500),
  look_again_on TEXT CHECK (look_again_on IS NULL OR look_again_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  research_batch_id TEXT REFERENCES research_batches (id) ON DELETE SET NULL,
  -- The Levuche page made for the creator (phase 2 links it).
  site_id TEXT,
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 2000),
  -- An optional team member who looks after the lead.
  owner_id TEXT,
  created_by TEXT NOT NULL,
  created_via TEXT NOT NULL CHECK (created_via IN ('person', 'agent')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_contacted_at TEXT,
  CHECK (
    status NOT IN ('rejected', 'on_hold', 'do_not_contact')
    OR length(trim(coalesce(status_reason, ''))) >= 3
  )
);
-- The table pages by these, so a list never scans every lead.
CREATE INDEX leads_by_created ON leads (created_at, id);
CREATE INDEX leads_by_status ON leads (status, created_at, id);
CREATE INDEX leads_by_updated ON leads (updated_at, id);
CREATE INDEX leads_by_batch ON leads (research_batch_id) WHERE research_batch_id IS NOT NULL;
CREATE UNIQUE INDEX leads_by_site ON leads (site_id) WHERE site_id IS NOT NULL;

-- One row per social account. platform + handle is unique: the main guard
-- against saving one creator twice, kept by the database so two saves at
-- the same moment can't both land.
CREATE TABLE lead_accounts (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN (
    'instagram', 'youtube', 'facebook', 'x', 'linkedin', 'tiktok',
    'threads', 'website', 'email'
  )),
  -- Normalized by src/lib/leads.ts: lower case, no @, no trailing slash or
  -- query. A website is its host and path; an email the address.
  handle TEXT NOT NULL CHECK (length(handle) BETWEEN 1 AND 200),
  -- The canonical profile address, built by the app (https only), or a
  -- mailto: for an email.
  url TEXT NOT NULL CHECK (url GLOB 'https://*' OR url GLOB 'mailto:*'),
  followers INTEGER CHECK (followers IS NULL OR followers >= 0),
  followers_checked_at TEXT,
  -- Where the follower figure came from, e.g. the profile page.
  source TEXT CHECK (source IS NULL OR length(source) <= 120),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  has_link_page INTEGER NOT NULL DEFAULT 0 CHECK (has_link_page IN (0, 1)),
  can_message TEXT NOT NULL DEFAULT 'unknown' CHECK (can_message IN ('yes', 'no', 'unknown')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX lead_accounts_unique ON lead_accounts (platform, handle);
CREATE INDEX lead_accounts_by_lead ON lead_accounts (lead_id);

-- Every change to a lead, by whom and how: never updated or deleted by the
-- app. No foreign key, so a lead's history outlives a merge.
CREATE TABLE lead_events (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN (
    'created', 'edited', 'status', 'account_added', 'account_changed',
    'account_removed', 'seen_again'
  )),
  from_value TEXT CHECK (from_value IS NULL OR length(from_value) <= 500),
  to_value TEXT CHECK (to_value IS NULL OR length(to_value) <= 500),
  user_id TEXT NOT NULL,
  via TEXT NOT NULL CHECK (via IN ('person', 'agent')),
  -- The AI agent's client id, when via is agent.
  client_id TEXT,
  -- The research batch a 'seen_again' (a duplicate found by research)
  -- belongs to.
  batch_id TEXT,
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX lead_events_by_lead ON lead_events (lead_id, at);
CREATE INDEX lead_events_by_user ON lead_events (user_id, at);
CREATE INDEX lead_events_by_batch ON lead_events (batch_id) WHERE batch_id IS NOT NULL;
CREATE TRIGGER lead_events_no_update BEFORE UPDATE ON lead_events
BEGIN SELECT RAISE(ABORT, 'lead_events is append-only'); END;
-- History goes only with its lead: when a creator asks for their data to
-- be deleted, the lead is deleted first, then its events.
CREATE TRIGGER lead_events_no_delete BEFORE DELETE ON lead_events
WHEN EXISTS (SELECT 1 FROM leads WHERE id = OLD.lead_id)
BEGIN SELECT RAISE(ABORT, 'lead_events stays while its lead exists'); END;
