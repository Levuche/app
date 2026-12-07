-- Daily totals of page stats (#460, docs/ANALYTICS.md section 7), kept 25
-- months (D4). Analytics Engine keeps the raw points three months; the
-- sites Worker's nightly job (03:00 UTC) sums yesterday's points per site,
-- kind and dimension into here, the top 50 values and the rest as
-- '(other)'. Only totals: no time of day, nothing about one visit.
-- A purged site's rows go with it (purgeDeletedSites).
CREATE TABLE page_stats_daily (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- YYYY-MM-DD, UTC.
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- view, click (a short link) or link (a link on the page).
  kind TEXT NOT NULL CHECK (kind IN ('view', 'click', 'link')),
  -- total, or one of DIMENSIONS in src/lib/page-stats.ts.
  dim TEXT NOT NULL,
  -- '' for total; parts of a many-part value are tab-separated.
  value TEXT NOT NULL,
  count INTEGER NOT NULL CHECK (count >= 0),
  PRIMARY KEY (site_id, day, kind, dim, value)
);
CREATE INDEX page_stats_daily_by_day ON page_stats_daily (day, kind, dim);
