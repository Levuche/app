-- A picture from another site, copied into a site's own pictures when a
-- page showing it is published, so a live page loads it from here and
-- never from that site (kept-pictures.ts). One row per site and address:
-- the next publish shows the same copy, and Discard changes puts the
-- address back. Rows go with the site, and a row whose picture was swept
-- is ignored.
CREATE TABLE kept_pictures (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (length(source) BETWEEN 9 AND 2048),
  file_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (site_id, source)
);
CREATE INDEX kept_pictures_file ON kept_pictures (site_id, file_id);
