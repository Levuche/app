-- Fonts creators upload for their pages (C11). The bytes are in R2 (the
-- FILES binding) under fonts/<id>; a row here says which site a font belongs
-- to, what kind of font file it is and how big, so it counts toward the
-- site's storage. Which name, weight and style it is for lives in the
-- site's theme, with the address it's served at (/fonts/<id>.<ending>).
CREATE TABLE site_fonts (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  format TEXT NOT NULL
    CHECK (format IN ('woff2', 'woff', 'truetype', 'opentype')),
  bytes INTEGER NOT NULL CHECK (bytes > 0 AND bytes <= 2097152),
  -- The Buildbase user, or the agent's user, who uploaded it.
  uploaded_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX site_fonts_by_site ON site_fonts (site_id, created_at);
