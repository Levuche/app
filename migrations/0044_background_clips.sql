-- Short clips for a video background (app#999): an MP4 or WebM file of up
-- to 8 MB and about 15 seconds, kept beside the pictures (#24) so each
-- site's storage, publish checks and clean-up count them too. The bytes are
-- in R2 under files/<id>, as a picture's are.
--
-- SQLite can't change a CHECK, so both tables are copied into new ones
-- with the same columns and indexes and the two video types added. No
-- other table refers to either.
CREATE TABLE files_new (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('image/jpeg', 'image/png', 'image/webp',
                                     'video/mp4', 'video/webm')),
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  -- A picture's size, or a clip's picture size.
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  -- The Buildbase user who uploaded it.
  uploaded_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO files_new (id, site_id, type, bytes, width, height, uploaded_by,
                       created_at)
  SELECT id, site_id, type, bytes, width, height, uploaded_by, created_at
  FROM files;
DROP TABLE files;
ALTER TABLE files_new RENAME TO files;
CREATE INDEX files_by_site ON files (site_id, created_at);

-- Upload addresses: one per picture or clip, for ten minutes, used once.
-- Only a hash of the address's token is kept.
CREATE TABLE uploads_new (
  token_hash TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('image/jpeg', 'image/png', 'image/webp',
                                     'video/mp4', 'video/webm')),
  -- The size the browser said it would send; the upload can't be bigger.
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  uploaded_by TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
INSERT INTO uploads_new (token_hash, site_id, type, bytes, uploaded_by,
                         expires_at)
  SELECT token_hash, site_id, type, bytes, uploaded_by, expires_at
  FROM uploads;
DROP TABLE uploads;
ALTER TABLE uploads_new RENAME TO uploads;
CREATE INDEX uploads_by_site ON uploads (site_id);
