-- A page's email tools (docs/SITES.md, "Email tools"): where new newsletter
-- sign-ups are sent on, and each send until it went.
--
-- The key is kept sealed (src/lib/email-tool-keys.ts): only a Worker with
-- the environment's Buildbase token can open it, and only in its own row.
CREATE TABLE email_tools (
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  tool TEXT NOT NULL CHECK (
    tool IN ('mailchimp', 'kit', 'mailerlite', 'klaviyo', 'beehiiv')
  ),
  key_sealed TEXT NOT NULL CHECK (length(key_sealed) BETWEEN 40 AND 2000),
  -- The key's last 4 characters, all that is ever shown of it.
  key_end TEXT NOT NULL CHECK (length(key_end) = 4),
  key_at TEXT NOT NULL,
  -- The account's own name there, when the tool says it.
  account TEXT CHECK (account IS NULL OR length(account) <= 200),
  -- The list picked for new sign-ups; none until one is.
  list_id TEXT CHECK (list_id IS NULL OR length(list_id) BETWEEN 1 AND 100),
  list_name TEXT CHECK (list_name IS NULL OR length(list_name) <= 200),
  -- Whether the tool is told to ask each person to confirm.
  ask_to_confirm INTEGER NOT NULL DEFAULT 0 CHECK (ask_to_confirm IN (0, 1)),
  made_by TEXT NOT NULL CHECK (length(made_by) BETWEEN 1 AND 200),
  made_at TEXT NOT NULL,
  -- When a list was first picked: sign-ups count from then on.
  connected_at TEXT,
  -- Stopped, because the tool doesn't know the key, the key may not add
  -- people there, or the list is gone. Sign-ups wait meanwhile.
  stopped_at TEXT,
  stopped_for TEXT CHECK (stopped_for IN ('key', 'access', 'list')),
  -- When the owner and admins were emailed that it stopped.
  told_at TEXT,
  -- When a sign-up was first given up on after all its tries, and when they
  -- were emailed that. Both end with the first one that goes after the email.
  gave_up_at TEXT,
  gave_up_told_at TEXT,
  UNIQUE (site_id, tool)
);

CREATE TABLE email_tool_sends (
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  connection_id TEXT NOT NULL REFERENCES email_tools (id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- The sign-up, by its id in form_answers. The email itself is never here:
  -- it's read from there when it's sent.
  answer_id TEXT NOT NULL CHECK (length(answer_id) BETWEEN 1 AND 120),
  -- A one-way hash of the page and the address, as in news_signups, so that
  -- someone who stops the page's emails is taken out of what waits. Only
  -- while it may still be sent.
  email_key TEXT CHECK (email_key IS NULL OR length(email_key) = 64),
  made_at TEXT NOT NULL,
  -- left: they had unsubscribed in the tool, so they weren't added.
  -- gone: the sign-up was deleted before it went.
  -- stopped: they stopped the page's emails before it went.
  state TEXT NOT NULL DEFAULT 'waiting'
    CHECK (state IN ('waiting', 'sent', 'left', 'failed', 'gone', 'stopped')),
  tries INTEGER NOT NULL DEFAULT 0,
  -- When it's tried next.
  next_at TEXT NOT NULL,
  -- Until when the Worker that took it has it to itself. Apart from next_at,
  -- which a new key or list moves to now.
  leased_until TEXT,
  -- What came of the last try, in a word (Outcome in email-tool-calls.ts).
  outcome TEXT CHECK (outcome IS NULL OR length(outcome) <= 20),
  done_at TEXT,
  UNIQUE (connection_id, answer_id)
);
CREATE INDEX email_tool_sends_due ON email_tool_sends (next_at)
  WHERE state = 'waiting';
CREATE INDEX email_tool_sends_by_site ON email_tool_sends (site_id, made_at);
