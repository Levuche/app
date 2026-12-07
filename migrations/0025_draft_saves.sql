-- Who last saved each shared part of a site's draft, and when (#437): one
-- row per part (a section, a screen's arrangement, the design, the sharing
-- words and look, link tagging, the footer, a short link, a policy...),
-- named by `what` (src/lib/draft-saves.ts). A save refused because a
-- teammate saved the same part meanwhile names them from here ("Sam
-- changed this section a minute ago"), and the Publish screen notes when
-- someone else changed the draft in the last few minutes. Only the
-- Buildbase user id and whether an AI agent saved for them, never what was
-- saved: the draft itself holds that.
CREATE TABLE draft_saves (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  what TEXT NOT NULL CHECK (length(what) BETWEEN 1 AND 200),
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 200),
  via TEXT NOT NULL CHECK (via IN ('person', 'agent')),
  saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (site_id, what)
);

CREATE INDEX draft_saves_by_time ON draft_saves (site_id, saved_at);
