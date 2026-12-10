-- Leads, phase 2 (owner's plan, 10 Dec 2026): pages and showcases. A lead
-- is linked to one Levuche page (leads.site_id, from 0040). Its showcase,
-- share links and claim stay where the showcase system keeps them (sites,
-- showcase_links, showcase_claims): the lead reads them, so nothing is kept
-- twice. What the showcase system doesn't hold is the team's check of the
-- showcase on a phone, a tablet and a computer, kept on the lead here.
ALTER TABLE leads ADD COLUMN showcase_tested_at TEXT;
ALTER TABLE leads ADD COLUMN showcase_tested_by TEXT;
ALTER TABLE leads ADD COLUMN showcase_test_notes TEXT
  CHECK (showcase_test_notes IS NULL OR length(showcase_test_notes) <= 2000);

-- The history learns what pages and showcases do to a lead, and changes
-- the system makes itself (claimed and expired come from the showcase).
-- SQLite can't change a CHECK, so the table is copied into a new one with
-- the same columns, indexes and triggers. The triggers go first, since
-- the copy and the drop must not trip them.
DROP TRIGGER lead_events_no_update;
DROP TRIGGER lead_events_no_delete;
CREATE TABLE lead_events_new (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN (
    'created', 'edited', 'status', 'account_added', 'account_changed',
    'account_removed', 'seen_again', 'site_linked', 'site_unlinked',
    'showcase_made', 'showcase_tested', 'share_link_made'
  )),
  from_value TEXT CHECK (from_value IS NULL OR length(from_value) <= 500),
  to_value TEXT CHECK (to_value IS NULL OR length(to_value) <= 500),
  user_id TEXT NOT NULL,
  via TEXT NOT NULL CHECK (via IN ('person', 'agent', 'system')),
  client_id TEXT,
  batch_id TEXT,
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO lead_events_new
  (id, lead_id, type, from_value, to_value, user_id, via, client_id,
   batch_id, note, at)
  SELECT id, lead_id, type, from_value, to_value, user_id, via, client_id,
   batch_id, note, at FROM lead_events;
DROP TABLE lead_events;
ALTER TABLE lead_events_new RENAME TO lead_events;
CREATE INDEX lead_events_by_lead ON lead_events (lead_id, at);
CREATE INDEX lead_events_by_user ON lead_events (user_id, at);
CREATE INDEX lead_events_by_batch ON lead_events (batch_id) WHERE batch_id IS NOT NULL;
CREATE TRIGGER lead_events_no_update BEFORE UPDATE ON lead_events
BEGIN SELECT RAISE(ABORT, 'lead_events is append-only'); END;
CREATE TRIGGER lead_events_no_delete BEFORE DELETE ON lead_events
WHEN EXISTS (SELECT 1 FROM leads WHERE id = OLD.lead_id)
BEGIN SELECT RAISE(ABORT, 'lead_events stays while its lead exists'); END;
