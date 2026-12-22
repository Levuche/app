-- Font uploads that go straight to the bucket (app#1144), then are checked
-- and kept (app#1145). A row is made when the editor or an agent asks to
-- upload; the file goes to font-uploads/<id> in FILES, with a presigned
-- address or the app's own one-time address (token_hash). Rows also count
-- a page's uploads in the last hour (app#1147) and are cleared after a day.
CREATE TABLE font_uploads (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- The app's own upload address, as a hash; empty once it's used.
  token_hash TEXT UNIQUE,
  -- waiting for the file, checking it, done (font_id kept), or refused.
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'checking', 'done', 'refused')),
  -- The size the sender said it would send; the file can't be bigger.
  bytes INTEGER NOT NULL CHECK (bytes > 0 AND bytes <= 10485760),
  -- What the creator chose over what the file says, if anything.
  name TEXT,
  weight TEXT,
  italic INTEGER,
  uploaded_by TEXT NOT NULL,
  -- Who ticked "I may use this font on the web".
  licence_by TEXT NOT NULL,
  -- Once done: the kept font, the face for the design and what the file
  -- said (JSON). Once refused: why (a short code, as 'restricted').
  font_id TEXT,
  face TEXT,
  found TEXT,
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  -- When the file has to have arrived by.
  expires_at TEXT NOT NULL
);
CREATE INDEX font_uploads_by_site ON font_uploads (site_id, created_at);
