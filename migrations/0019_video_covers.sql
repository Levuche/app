-- YouTube's cover picture of a video, copied into a site's own pictures
-- when a page showing it is published (#262), so a live page never loads
-- it from Google. One row per site and video: the next publish shows the
-- same copy. Rows go with the site, and a row whose picture was swept is
-- ignored.
CREATE TABLE video_covers (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  video_id TEXT NOT NULL CHECK (length(video_id) BETWEEN 1 AND 64),
  file_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (site_id, video_id)
);
