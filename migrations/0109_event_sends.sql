-- Events a page sends to its owner's other apps (docs/SITES.md, "Events to
-- other apps"): the addresses they chose, and each send until it went.
--
-- An address gets a signed POST for each event it asked for. A send that
-- fails is tried again for about a day (src/lib/event-sends.ts), so it is
-- kept here meanwhile: which event, and what it was about by its id. A
-- visitor's answer is never copied: it's read from form_answers when it's
-- sent, so one deleted meanwhile is never sent on.
CREATE TABLE event_addresses (
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  url TEXT NOT NULL CHECK (length(url) BETWEEN 12 AND 2000),
  -- What signs each send, so the other app can tell it came from Levuche.
  -- Shown once, when it's made. Needed whole to sign, so it can't be hashed.
  secret TEXT NOT NULL CHECK (length(secret) BETWEEN 20 AND 100),
  -- The events it gets, as a JSON list of names (EVENTS).
  events TEXT NOT NULL CHECK (json_valid(events)),
  made_by TEXT NOT NULL CHECK (length(made_by) BETWEEN 1 AND 200),
  made_at TEXT NOT NULL,
  -- The first send given up on since one last went through.
  failing_since TEXT,
  -- Stopped after days of failing, or because the app said it's gone.
  paused_at TEXT,
  -- When the owner and admins were emailed that it stopped.
  told_at TEXT,
  UNIQUE (site_id, url)
);

CREATE TABLE event_sends (
  -- The send's own id: the same on every try, so it can be handled once.
  id TEXT PRIMARY KEY CHECK (length(id) = 36),
  address_id TEXT NOT NULL REFERENCES event_addresses (id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  event TEXT NOT NULL CHECK (length(event) BETWEEN 1 AND 60),
  -- What it's about, by id: an answer, or Buildbase's own event. An event
  -- that comes twice is sent once.
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 120),
  -- What it says besides: ids and states only, never a person's details.
  data TEXT NOT NULL CHECK (json_valid(data)),
  made_at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'waiting'
    CHECK (state IN ('waiting', 'sent', 'failed', 'gone')),
  tries INTEGER NOT NULL DEFAULT 0,
  -- When it's tried next; pushed ahead while someone is sending it.
  next_at TEXT NOT NULL,
  -- What the other app answered last: its status, 0 when it didn't.
  answer INTEGER,
  done_at TEXT,
  UNIQUE (address_id, event, subject)
);
CREATE INDEX event_sends_due ON event_sends (next_at) WHERE state = 'waiting';
CREATE INDEX event_sends_by_site ON event_sends (site_id, made_at);
