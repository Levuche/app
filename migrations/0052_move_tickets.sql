-- Moving a guest's page into the account they already have (#1112). When
-- a guest's email already has a Levuche account, the guest's own session
-- writes a ticket for their page before they sign in with that account;
-- /move then moves the page into a new workspace of that account. The
-- cookie holds the ticket's secret; only its SHA-256 is kept here. A
-- ticket lasts 30 minutes and is used once.
CREATE TABLE move_tickets (
  token_hash TEXT PRIMARY KEY,
  guest_id TEXT NOT NULL,
  site_id TEXT NOT NULL REFERENCES sites (id),
  workspace_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  used_by TEXT,
  moved_to TEXT
);

CREATE INDEX move_tickets_site ON move_tickets (site_id);
